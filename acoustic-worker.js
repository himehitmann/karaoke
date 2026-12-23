/*
Hime local acoustic aligner

Local JavaScript, feature extraction, language rules, alignment, data-generation process and learned parameters are new work. The small acoustic classifier was fitted to synthetic utterances produced locally with the supplied CMU Flite 2.2 English voices, mixed with original synthesized accompaniment. A small subset of English pronunciations derives from CMU Flite’s lexicon. No recorded speech, Flite executable or third-party acoustic model is embedded. The notices applicable to the source used to generate these data follow.

Authors:
			Carnegie Mellon University and
			Centre for Speech Technology Research
			University of Edinburgh, UK

Copyright (c) 1998-2001 by Carnegie Mellon University and
            Centre for Speech Technology Research
            University of Edinburgh, UK
			All Rights Reserved.

License:
	Permission is hereby granted, free of charge, to use and distribute
  this software and its documentation without restriction, including
  without limitation the rights to use, copy, modify, merge, publish,
  distribute, sublicense, and/or sell copies of this work, and to
  permit persons to whom this work is furnished to do so, subject to
  the following conditions:
   1. The code must retain the above copyright notice, this list of
      conditions and the following disclaimer.
   2. Any modifications must be clearly marked as such.
   3. Original authors' names are not deleted.
   4. The authors' names are not used to endorse or promote products
      derived from this software without specific prior written
      permission.

  THE UNIVERSITY OF EDINBURGH, CARNEGIE MELLON UNIVERSITY AND THE
  CONTRIBUTORS TO THIS WORK DISCLAIM ALL WARRANTIES WITH REGARD TO
  THIS SOFTWARE, INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY
  AND FITNESS, IN NO EVENT SHALL THE UNIVERSITY OF EDINBURGH, CARNEGIE
  MELLON UNIVERSITY NOR THE CONTRIBUTORS BE LIABLE FOR ANY SPECIAL,
  INDIRECT OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER
  RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN  AN ACTION
  OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
  OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

Authors:	Language Technologies Institute
			Alan W Black <awb@cs.cmu.edu>
			David Huggins-Daines <dhd@cepstral.com>
			and others (see ACKNOWLEDGEMENTS for details)

Copyright: Copyright (c) 1999-2001 by:
			Language Technologies Institute
			Carnegie Mellon University
			All Rights Reserved.

License:
	Permission is hereby granted, free of charge, to use and distribute
 this software and its documentation without restriction, including
 without limitation the rights to use, copy, modify, merge, publish,
 distribute, sublicense, and/or sell copies of this work, and to
 permit persons to whom this work is furnished to do so, subject to
 the following conditions:
  1. The code must retain the above copyright notice, this list of
     conditions and the following disclaimer.
  2. Any modifications must be clearly marked as such.
  3. Original authors' names are not deleted.
  4. The authors' names are not used to endorse or promote products
     derived from this software without specific prior written
     permission.

 CARNEGIE MELLON UNIVERSITY AND THE CONTRIBUTORS TO THIS WORK
 DISCLAIM ALL WARRANTIES WITH REGARD TO THIS SOFTWARE, INCLUDING
 ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS, IN NO EVENT
 SHALL CARNEGIE MELLON UNIVERSITY NOR THE CONTRIBUTORS BE LIABLE
 FOR ANY SPECIAL, INDIRECT OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
 WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN
 AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION,
 ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
 THIS SOFTWARE.
*/
/* Hime · Local acoustic alignment. This model was fitted to newly synthesized
   phoneme-labelled speech from CMU Flite 2.2 mixed with original synthetic
   backing tracks. See acoustic-LICENSE.txt. No recordings or runtime libraries
   from Flite are included. */
(() => {
  'use strict';
  const model = {"labels":["pau","ah","aa","eh","ae","ih","iy","ow","uw","er","ay","ey","aw","oy","ng","m","l","r","w","y","s","sh","f","th","h","k","t","p","b","d","g"],"hidden":54,"w1":[-767,-779,-1091,582,1258,377,-86,153,128,-149,-55,88,216,146,280,121,74,171,122,134,41,-688,692,-857,-422,46,19,529,-944,403,60,13,-162,471,654,270,116,-343,-485,-311,-219,232,-56,-1,148,-204,267,217,310,303,420,340,-491,1059,-515,-299,412,505,366,-37,-174,-191,34,-296,171,402,-3,-82,162,368,-51,-493,104,493,-396,34,17,-583,17,753,37,-461,-92,86,229,-687,-194,219,-200,246,-152,-66,435,444,811,863,629,372,139,60,144,-118,311,-310,-253,-619,724,-158,-16,1001,376,337,25,-155,-89,395,15,148,127,-125,-237,-27,81,-182,-137,204,-27,-91,-141,-250,-103,76,-186,673,-1935,-1075,-1454,-1417,-363,-350,365,60,497,-690,-463,114,453,154,-193,-395,576,445,479,-174,-454,-307,-43,-192,127,484,306,289,156,327,345,1752,-630,-546,-544,301,79,76,-9,105,57,-68,-398,-188,-187,-86,54,134,26,-97,160,349,-178,14,184,-13,1138,533,-2402,-534,310,36,659,-72,-35,-60,400,115,181,52,-63,-210,-444,99,113,216,138,88,132,-24,193,111,-163,-847,76,-40,-87,1368,274,1070,131,147,17,134,-178,-291,-430,38,-101,171,182,-507,-610,-507,-546,-125,580,845,868,758,121,-966,99,-359,150,-334,186,-4,1,7,-19,-87,156,-102,5,313,443,290,79,-430,-787,-351,-502,113,261,357,146,359,-16,-98,37,961,1874,-1493,-399,17,57,229,327,12,-488,11,-103,-89,353,266,24,283,107,332,-96,-602,-660,-497,-177,268,279,743,-53,506,-161,-11,88,233,378,-51,6,-24,116,346,40,-598,-196,-69,-214,50,-321,-571,-783,-167,54,-419,112,317,566,443,-551,171,-88,-43,-392,1262,94,162,-47,-108,329,-85,-119,-418,-910,-884,-294,-494,-235,-130,111,-141,330,539,801,630,420,384,-611,-266,-210,-94,-403,-84,516,171,489,103,-241,156,-296,-64,-137,489,483,157,-70,-191,2,289,-37,100,-258,-380,-167,-12,-665,1018,780,254,427,1543,-263,-460,-188,1002,496,339,-633,-140,-458,189,-14,-12,270,57,-51,-130,125,109,12,-106,-135,-479,-92,1290,-280,602,42,-497,-215,71,311,449,-157,-73,-106,-12,439,186,12,-698,-459,-157,-188,-287,-236,34,-229,336,372,258,-631,1062,-496,1308,1056,-235,137,241,354,265,-168,-343,-20,89,-303,34,98,-529,-172,-105,-205,-175,-95,0,-7,456,173,558,1033,-411,12,-702,-1066,-668,30,263,573,-352,-446,-359,4,-243,57,18,-62,53,-273,6,-79,-15,-147,-96,-243,116,-1,-272,20,-453,579,423,-265,-1108,63,446,53,-662,-322,204,415,-180,-107,29,-523,-768,-513,-495,-14,-228,287,320,498,369,451,814,267,-883,-180,-1012,-405,1679,-27,450,517,-776,-1243,-308,270,24,-371,-132,-51,32,100,-237,-4,367,106,667,398,119,410,177,73,-422,-454,407,397,59,-440,182,191,-168,-947,-320,-338,672,976,219,-456,-502,-751,-128,116,-180,-553,-642,-353,704,515,568,140,-532,-121,139,-492,-449,-259,-32,315,104,633,-13,-271,-66,47,-34,338,7,-188,263,-155,-3,19,2,-366,-160,-397,97,851,528,-926,1009,837,-978,19,-301,-420,452,729,-150,-371,336,601,-80,-93,59,201,74,28,-48,-135,-41,-519,-235,-285,-280,-272,-331,36,-248,334,2003,40,40,101,-18,-53,102,-99,4,-60,20,-71,-53,-23,-19,-323,-652,-1057,-671,-140,357,792,1651,-134,-430,-178,773,-1425,-49,-10,522,71,-515,-369,254,99,-53,-80,-104,-537,-397,-245,296,469,514,748,338,-407,-433,-50,-142,-493,-152,-924,-1627,1193,-1,858,268,398,-944,-625,297,185,180,-360,-117,123,-69,83,12,-160,-166,301,256,130,242,-159,42,-217,-94,-79,-76,-407,174,41,-47,91,265,227,264,-838,-679,-862,-351,622,708,708,664,584,245,-250,-216,-431,-395,259,-247,1,-384,-76,620,-403,440,163,336,168,237,-15,5,-280,-47,138,-72,160,127,-69,-8,-121,-270,-298,-53,-163,-236,-185,-97,994,-264,480,-86,-308,1294,-79,359,475,28,-542,-74,67,-58,-173,162,-39,136,163,-165,103,-134,92,-66,-372,-146,-22,23,1152,-1343,-777,-367,325,-532,78,-350,-114,-91,102,41,304,264,456,-124,-64,162,390,-27,-228,-157,122,155,162,72,293,-917,1181,-529,-213,-422,-676,1928,-316,157,105,-85,-101,-325,612,209,-409,-271,-233,-405,-658,-613,-356,-98,1112,1823,1403,1178,247,-915,146,-275,547,109,-82,1017,300,-64,128,-562,93,415,-168,252,-349,-605,-506,-191,455,142,-542,-457,45,648,533,-108,304,438,579,-278,452,572,-416,302,384,-544,119,348,-613,153,356,753,436,280,-41,-121,-217,277,-80,-149,-9,701,639,29,-74,-565,-335,1437,366,388,707,-240,84,377,2,-225,-9,23,359,221,69,24,170,533,-14,90,-20,21,-102,-163,-371,-608,-481,715,-318,-308,-50,-633,-1111,-770,252,399,316,-110,-973,-457,4,-552,-429,32,-25,-263,-149,-85,-68,-292,-91,-197,70,251,-172,68,-163,-213,-96,-151,-136,-1087,593,-158,-892,-236,584,400,765,-136,-966,-292,-373,-181,-7,-53,507,271,531,281,212,218,-293,7,-66,-620,-464,263,-172,392,782,-83,68,-103,-76,-16,-702,-103,-333,362,278,-328,-391,-70,-432,-425,-349,-341,-158,289,88,1321,-569,90,-452,196,-280,73,398,424,-26,-932,4,64,282,-64,354,-410,-174,183,-318,-479,-200,-195,-414,-277,-47,-59,384,592,429,-753,-229,612,-250,135,101,-172,-95,-174,-173,108,82,1,141,188,149,-23,-219,-427,-110,-261,-310,1,16,133,292,-171,-252,-445,-2730,740,959,91,-1324,80,734,1173,-228,61,-178,398,67,-133,62,-49,-34,-95,-268,41,124,283,-15,-108,-440,-401,-20,-609,-266,-389,-274,60,656,218,52,-669,-164,442,242,65,177,130,243,592,127,205,23,-258,-86,7,-277,-12,-363,-427,382,459,-570,-402,-139,344,131,565,197,-584,-156,164,142,-119,-117,128,-339,-149,-167,-141,-277,49,-86,-171,-91,-167,88,644,-124,606,-281,382,-30,-449,-694,494,-11,64,490,-349,-757,-462,153,794,1045,584,-790,-1292,-166,275,462,91,47,-295,-126,167,-143,84,523,122,228,489,-680,381,-275,154,502,319,719,-387,-47,-309,-184,-5,457,335,270,-134,-401,-380,-355,114,194,351,229,-338,-566,273,177,262,16,-115,130,565,694,356,-762,-207,-99,-35,-109,-491,-546,-572,-85,-64,356,565,465,392,-224,-191,568,-744,-222,557,65,1158,-403,270,4,-400,-149,7,978,635,92,313,519,161,-230,150,-458,-467,-303,-558,-526,-90,601,691,-208,782,-287,-692,500,-13,-443,-150,-171,188,-22,771,1325,19,-531,-616,-348,233,493,377,475,64,118,218,207,141,-306,-689,-459,-475,194,-675,676,878,-38,-143,486,342,288,-80,-8,-307,-263,44,-254,-32,-162,-163,-172,-309,-57,-47,23,-70,-91,-38,-415,716,15,800,894,3065,458,33,269,-89,-168,-27,8,-483,-608,-560,142,220,-69,-275,-128,-222,119,165,417,130,382,-535,-156,-287,-175,-91,475,-619,481,-35,-582,-400,72,681,534,-13,-487,-120,207,-328,-801,-653,-234,-439,-418,155,168,208,344,469,-73,692,-564,-565,325,-64,-24,-264,259,753,-364,-169,-548,133,-300,122,-281,-369,-302,326,235,581,385,438,207,354,-247,-871,-322,1202,-3,-219,281,923,596,3,-439,-463,108,424,405,-284,-900,42,306,431,433,497,29,-643,-375,-523,-53,45,256,365,-225,-395,403,-401,-237,-84,-63,-263,1,-55,-417,228,-76,170,-370,-450,-708,-731,-323,123,406,156,-7,-74,274,599,468,1044,1166,1354,1303,1097,206,216,-13,-874,-1144,-630,-106,147,683,727,958,1095,408,236,-528,-471,-130,-171,-487,-235,-248,174,264,245,457,-18,-628,-154,-428,119],"b1":[1119,477,-479,960,-59,55,112,-458,158,77,191,-794,-395,-1108,-277,-760,-812,-573,309,1201,668,-1251,-10,-437,-176,-389,202,-1560,-976,1143,259,222,506,-336,-51,219,-418,-470,249,-642,-259,-888,232,48,-1344,182,524,-1188,419,-403,393,-164,629,-409],"w2":[653,128,6,-364,458,-227,-1142,-627,-936,-1014,94,-419,-318,-1069,372,-192,692,185,-201,1081,688,686,-27,-3305,-1197,164,-855,-551,42,-854,-171,-290,-303,199,-137,909,-46,630,-1233,1118,538,413,-620,97,-684,-56,-840,216,206,498,465,14,-882,342,-769,4,-4,-248,703,164,-103,308,431,72,70,-86,188,-429,1,-594,-440,-474,-538,-431,319,-406,-147,358,-412,-274,-620,412,494,601,-917,348,139,-93,-220,-493,-780,-10,-9,-935,145,-381,630,114,435,45,-277,-264,260,-163,173,341,323,-1258,-1050,-680,-485,332,667,1036,401,212,3,710,264,187,311,208,-665,-941,-228,423,-863,-351,-548,-90,431,618,12,-20,138,-986,663,845,-317,-739,884,193,-438,-10,-749,182,290,-666,27,326,207,-271,601,-503,-1024,-586,-720,15,-76,-82,215,-452,-912,317,-450,-677,-75,-204,-630,-27,-72,-219,-22,-569,-280,-234,413,458,95,-1209,776,-1005,1397,84,-149,-887,-127,250,632,-15,-26,757,-175,415,662,407,-1105,444,-138,161,-52,-1511,-102,-307,1069,-993,-921,59,794,-56,650,-770,247,89,364,-1493,-1821,-519,153,688,63,-212,565,460,-596,-286,-302,360,60,-547,-423,743,-221,-700,217,-1536,1172,-909,-234,-49,-234,586,256,-1091,205,1093,237,448,833,-253,-28,-55,-1264,218,-246,-1554,58,564,1400,-751,-1501,-553,319,-480,47,-1143,-121,50,398,-838,-1107,433,43,27,53,-151,-224,139,233,24,-230,-183,-219,-352,383,-67,-636,-344,1053,-366,87,572,28,-187,-103,-399,333,340,-732,203,-620,377,-591,-18,289,111,-423,-180,-60,-756,-422,-208,-300,-360,76,739,245,320,17,50,327,-837,4,-743,337,34,53,717,-262,-39,337,92,430,157,-768,388,299,127,-456,-621,-148,-85,228,255,-442,639,-470,946,254,160,-300,300,-348,-581,-529,135,-44,-334,330,-872,-127,-818,-107,3,-1022,-277,-546,1161,489,776,-362,767,-273,390,606,-591,-980,-490,-1612,-410,271,-648,-358,227,-249,89,-179,526,143,227,115,-566,465,-586,-812,261,-867,936,148,294,273,-392,-465,-216,-822,173,23,81,-405,-1093,-215,355,-558,-688,73,563,470,-228,367,-1259,-114,-35,1344,-335,499,539,-599,432,397,685,968,-271,-346,804,139,-422,147,-120,-193,-301,-54,-560,-382,84,-534,763,-10,-418,-192,-227,-309,181,-119,292,-593,-749,-316,-974,-123,1428,-6,-442,327,257,-684,218,183,-293,-323,-664,-376,102,-25,-654,-289,142,353,-107,217,1014,-157,185,608,-134,-11,188,-1537,1238,432,-408,212,994,-601,521,193,146,140,-1168,136,-338,465,-395,-203,-790,955,143,-527,-73,-109,-507,966,-902,227,437,470,229,-448,-590,449,145,-924,-355,1251,-899,-54,140,253,-173,867,279,-965,-1319,143,-430,18,-1027,-1107,621,315,844,-1160,-573,296,386,-628,666,1033,315,-637,387,-172,-262,851,311,-750,83,640,-724,966,-703,295,-1561,432,942,25,230,610,-1090,-575,310,-231,-71,974,-300,-318,752,-746,-572,1091,-1041,79,-870,916,-197,254,82,-365,-1580,-110,-581,-526,-241,-1115,-1577,-665,-552,-699,144,-491,467,-207,-53,153,50,-479,-84,143,-250,702,-818,-14,252,739,-1090,-9,255,-241,722,769,-125,850,-53,-1430,-4,222,245,809,-943,170,443,-120,253,343,-794,-199,358,29,724,304,1056,-44,187,-577,192,337,-1334,-1142,-1518,-981,-277,195,10,-51,488,515,-154,-395,32,810,-2050,-129,698,-1215,-123,-1292,-315,-237,-905,723,506,155,-1079,-950,-111,-79,198,-390,925,-450,725,239,-141,-60,-319,-321,-499,65,-1664,30,-970,674,-703,1249,-681,333,-689,52,477,-197,-111,730,-666,-858,-192,-480,31,-257,479,675,277,-424,810,70,-138,1094,109,124,-383,48,-16,60,-387,-1391,-354,372,573,102,-343,271,-158,-185,-846,274,-568,77,-247,-584,31,-418,37,678,-203,-288,-1028,-418,155,377,396,-255,-347,-350,216,-864,-254,-1802,-75,672,-63,-163,452,-104,-615,15,328,-149,-313,227,420,-695,936,-779,-90,185,29,64,-589,-161,246,-1103,209,516,420,-323,958,-382,42,768,-157,193,-311,213,-552,353,-336,-96,199,84,-339,-948,316,37,82,-355,453,287,-624,-497,-1072,73,5,1031,-10,-101,-201,-602,-618,-172,-247,29,-388,267,275,-1065,952,-335,62,61,94,-369,-302,-23,-74,-1061,-360,-89,247,-94,664,535,-150,754,11,-154,230,8,-565,376,-391,159,51,125,62,-579,-228,-331,-300,152,1191,77,-486,-251,-210,444,266,-689,-759,34,-799,-507,32,296,-151,1528,296,260,526,-1277,-333,-228,-39,-143,541,-1484,1146,-785,97,601,192,-695,-1277,-668,-128,-557,-401,-211,-669,-710,553,-846,-426,803,693,255,64,219,-124,-1027,375,588,155,180,-185,36,431,667,68,433,-266,-1762,490,428,-189,-325,513,-27,417,-326,245,-156,-1404,-153,423,332,-37,-38,137,382,60,-291,403,81,-111,573,-1517,17,441,68,-36,1017,-1255,-88,86,-715,-71,1212,-562,198,-248,465,175,-53,-411,-509,-1108,872,-58,-141,-813,-645,546,356,1244,153,-955,278,-695,-16,386,643,343,-439,163,190,412,-591,319,103,-21,602,571,-827,904,-681,130,281,-863,-853,-1229,-829,220,-26,-1547,1151,-858,-732,479,-921,-1040,588,266,-117,328,447,-151,-1081,-599,176,-110,645,531,-173,285,26,-530,479,739,149,-370,-53,346,-1070,-885,-164,-10,134,-437,-282,214,318,748,-245,705,619,44,-645,526,-221,389,-249,319,-502,41,-173,-356,935,-1066,49,369,-322,-965,-320,-826,-301,-368,65,-687,-631,533,-1072,149,213,588,273,887,-254,434,952,620,-477,95,718,22,-286,-366,1112,-312,-417,-165,-22,-456,-30,310,55,-517,-317,-367,444,-306,-118,99,286,0,-207,257,89,313,-20,-622,-478,51,346,21,-287,746,115,-83,352,-25,-67,841,150,239,-67,183,-579,-264,-511,-585,-121,2,175,-161,40,-68,357,236,7,596,786,-863,-128,-793,-163,-5,-112,-202,-15,-457,-226,834,310,429,-582,97,-358,-749,-238,435,376,779,636,55,-261,33,623,234,-601,-220,47,348,-53,206,428,491,-366,23,-846,-540,-473,2,-117,-344,-584,127,250,-230,310,323,645,691,-300,202,163,-264,152,-19,226,126,-21,360,680,-427,-137,201,81,-250,-203,232,-42,-684,-126,-1062,-403,-278,-242,-52,-357,-904,-2074,247,-28,-206,440,41,-344,276,-48,631,375,-3,183,-509,-807,-209,-330,-1014,296,-586,-666,847,-211,341,355,-171,-425,203,-2,-208,-212,-394,252,-443,-103,-130,526,-216,169,161,395,-84,-653,215,312,-119,-226,-1004,-379,109,-390,-191,-322,-959,-1657,458,-82,-221,-128,-202,356,39,-298,700,250,601,-424,239,-858,-193,-172,-274,143,178,-443,53,-231,204,683,-428,-463,770,-713,41,255,-28,924,306,62,240,202,36,-962,835,10,287,10,-245,3,-130,-291,226,-58,855,-266,-498,-733,-937,-1082,166,126,-358,144,661,-635,-356,-224,204,447,-434,-398,511,-1021,-196,-773,-122,51,-279,-322,-157,-194,0,533,-24,-448,-3,55,-184,541,-84,163,69,203,-136,345,-955,228,478,-422,618,55,-176,-290,-248,-216,-420,93,342,-36,-390,-171,-421,89,-142,-302,353,438,282,-325,182,-159,850,-140,-20,17,-122,-444,-188,-419,-718,-144,-66,-794,711,-279,475,534,30,-106,183,250,-469,-73,-711,423,-300,-200,-299,86,-629,16,278,-33,426,-503,58,-141,-537,-137,-31,-206,-70,12,-573,-45,-66,-337,342,-317,106,241,432,-104,33,37,807,25,208,-643,23,-625,158,-389,-439,70,195,-274,-154,171,31,334,-440,-256,-332,-181,150,-69,-540,-185,-297,-175,-446,44,-530,185,441,9,383,168,-29,-271,153,-9,-459,-255,342,-380,-405,-38,-419,-178,-276,-235,45,403,185,-232,42,-21,956,-4,262,-542,134,475,85,-348,-847,21,424,145,96,0,402,772,-290,140,-502,-599,-37,-195,-275,-265,-292,181,-714,-46,-133,143,280,140,151,-160,-446,-483,-29,-332,-375,-182,618,-32,-414,106,-621,-60,-134,373,-13,213,-10,472,186,-192,510,-262,387,-324,348,-138,-67,-346,-251,102,-47,-410,-394,-73,847,784,94,81,197,-364,-617,-47,-332,210,-293,11,123,465,-338,-326,264,-171,-9,-501,-300,-631,-762,-151,-147,-179,221,-85,13,320,-354,-379,-204,182,-102,297,-104,321,129,-45,645,-142,356,-648,215,-485,262,-556,-549,361,62,-129,-350,10,76,271,223,-91,173,-336,-215,75,-566,-185,-398,388,469,165,-421,-50,542,-445,18,-194,-288,-853,-256,-55,-368,-24,354,237,-715,482,-255,602,-171,-24,286,323,-270,369,-367,-233,615,-270,273,-359,152,-556,-234,-209,-780,-8,152,-85,65,-38,174],"b2":[140,368,-800,241,575,552,273,74,-227,-230,154,-115,550,-839,602,-52,201,-440,-254,-565,-28,-809,610,423,43,-248,371,-670,-229,120,-371],"lex":{"a":"L","about":"B]M[","above":"B]BW","across":"BZRHU","afraid":"BWRL^","after":"EW[J","again":"B_DO","against":"B_DOU[","ain't":"LO[","all":"HQ","alone":"BQHO","alright":"HQRK[","always":"HQSLU","an":"EO","and":"EO^","another":"BOBXJ","answer":"EOUJ","answers":"EOUJU","anyone":"DOGSBO","anywhere":"DOGSDR","are":"CR","arms":"CRPU","around":"JMO^","awake":"BSLZ","away":"BSL","back":"]EZ","bad":"]E^","balcony":"]EQZBOG","be":"]G","beautiful":"]TI[BWBQ","because":"]FZHU","been":"]FO","before":"]FWHR","beginning":"]F_FOFO","behind":"]FYKO^","being":"]GFO","believe":"]FQGW","belong":"]FQHO","below":"]FQH","best":"]DU[","better":"]D[J","between":"]F[SGO","beyond":"]FCO^","bird":"]J^","black":"]QEZ","blue":"]QI","body":"]C^G","break":"]RLZ","breaking":"]RLZFO","breaks":"]RLZU","breath":"]RDX","breathe":"]RGX","breathing":"]RGXFO","bridges":"]RFVBU","bright":"]RK[","brightest":"]RK[BU[","bring":"]RFO","bringing":"]RFOFO","broken":"]RHZBO","burn":"]JO","burning":"]JOFO","but":"]B[","by":"]K","call":"ZHQ","calling":"ZHQFO","calls":"ZHQU","can":"ZEO","can't":"ZEO[","cannot":"ZEOC[","cast":"ZEU[","chorus":"ZHRBU","cinema":"UFOBPB","city":"UF[G","clean":"ZQGO","clear":"ZQFR","close":"ZQHU","closed":"ZQHU^","closer":"ZQHUJ","clouds":"ZQM^U","cold":"ZHQ^","colors":"ZBQJU","colours":"ZBQJU","come":"ZBP","coming":"ZBPFO","could":"ZI^","couldn't":"ZI^O[","cry":"ZRK","crying":"ZRKFO","dance":"^EOU","dancing":"^EOUFO","dark":"^CRZ","darkness":"^CRZOBU","dawn":"^HO","day":"^L","days":"^LU","dazzling":"^EUBQFO","deep":"^G\\","did":"^F^","didn't":"^F^O[","different":"^FWJBO[","dirty":"^J[G","distance":"^FU[BOU","distant":"^FU[BO[","divide":"^FWK^","do":"^I","does":"^BU","doesn't":"^BUO[","don't":"^HO[","done":"^BO","door":"^HR","doors":"^HRU","down":"^MO","dream":"^RGP","dreaming":"^RGPFO","dreams":"^RGPU","driving":"^RKWFO","dusk":"^BUZ","dust":"^BU[","each":"GV","earth":"JX","echo":"DZH","echoes":"DZHU","electric":"FQDZ[RFZ","else":"DQU","emptiness":"DP\\[GOBU","ended":"DO^B^","ending":"DO^FO","enough":"FOBW","ever":"DWJ","every":"DWJG","everything":"DWRGXFO","everywhere":"DWRGSDR","eye":"K","eyes":"KU","face":"WLU","fade":"WL^","fading":"WL^FO","fair":"WDR","fall":"WHQ","fallin'":"WEQFO","falling":"WHQFO","familiar":"WBPFQTJ","far":"WCR","fast":"WEU[","fear":"WFR","fears":"WFRU","feel":"WGQ","feeling":"WGQFO","feelings":"WGQFOU","feels":"WGQU","feet":"WG[","find":"WKO^","fire":"WKJ","fireflies":"WKJBWQGU","first":"WJU[","five":"WKW","flames":"WQLPU","floating":"WQH[FO","flowers":"WQMJU","flowing":"WQHFO","fly":"WQK","flying":"WQKFO","footprints":"WI[\\RFO[U","footsteps":"WI[U[D\\U","for":"WHR","forever":"WJDWJ","forget":"WJ_D[","forgets":"WJ_D[U","found":"WMO^","four":"WHR","fraction":"WREZVBO","free":"WRG","from":"WRBP","gentle":"VDO[BQ","gently":"VDO[QG","give":"_FW","giving":"_FWFO","glass":"_QEU","glow":"_QH","go":"_H","goes":"_HU","going":"_HFO","gold":"_HQ^","golden":"_HQ^BO","gone":"_HO","good":"_I^","goodbye":"_I^]K","green":"_RGO","ground":"_RMO^","guitar":"_F[CR","had":"YE^","half":"YEW","hand":"YEO^","hands":"YEO^U","happy":"YE\\G","has":"YEU","hasn't":"YEUO[","have":"YEW","haven't":"YLWDO[","he":"YG","he'd":"YG^","head":"YD^","hear":"YFR","heard":"YJ^","hearing":"YFRFO","heart":"YCR[","hearts":"YCR[U","heavy":"YDWG","hello":"YBQH","her":"YJ","here":"YFR","hey":"YL","higher":"YKJ","highway":"YKSL","him":"YFP","his":"YFU","hold":"YHQ^","holding":"YHQ^FO","home":"YHP","honey":"YBOG","hope":"YH\\","hopes":"YH\\U","hoping":"YH\\FO","horizon":"YJKUBO","hot":"YC[","hour":"MJ","hours":"MJU","how":"YM","hurt":"YJ[","hurtin":"YJ[FO","hurting":"YJ[FO","hurts":"YJ[U","i":"K","i'll":"KQ","i'm":"KP","i've":"KW","if":"FW","in":"FO","inside":"FOUK^","into":"FO[I","is":"FU","it":"F[","it's":"F[U","its":"F[U","keep":"ZG\\","keeping":"ZG\\FO","king":"ZFO","kiss":"ZFU","kisses":"ZFUBU","knew":"OI","know":"OH","knowing":"OHFO","known":"OHO","knows":"OHU","last":"QEU[","laugh":"QEW","laughter":"QEW[J","lead":"QD^","leading":"QG^FO","leave":"QGW","leaves":"QGWU","left":"QDW[","let":"QD[","let's":"QD[U","lets":"QD[U","letters":"QD[JU","life":"QKW","light":"QK[","lights":"QK[U","like":"QKZ","liked":"QKZ[","likes":"QKZU","lines":"QKOU","listen":"QFUBO","listening":"QFUBOFO","little":"QF[BQ","live":"QFW","living":"QFWFO","lonely":"QHOQG","long":"QHO","look":"QIZ","looks":"QIZU","lost":"QHU[","loud":"QM^","louder":"QM^J","love":"QBW","loved":"QBW^","lovers":"QBWJU","loves":"QBWU","loving":"QBWFO","magic":"PEVFZ","maybe":"PL]G","me":"PG","mellow":"PDQH","melodies":"PDQB^GU","melody":"PDQB^G","memories":"PDPJGU","message":"PDUBV","messages":"PDUBVBU","midnight":"PF^OK[","might":"PK[","mind":"PKO^","mine":"PKO","miss":"PFU","missing":"PFUFO","moment":"PHPBO[","moments":"PHPBO[U","moon":"PIO","morning":"PHROFO","mountain":"PMO[BO","mountains":"PMO[BOU","movement":"PIWPBO[","moving":"PIWFO","music":"PTIUFZ","must":"PBU[","my":"PK","myself":"PKUDQW","name":"OLP","names":"OLPU","near":"OFR","need":"OG^","needs":"OG^U","never":"ODWJ","new":"OI","next":"ODZU[","night":"OK[","nightfall":"OK[WHQ","nightglass":"OK[_QEU","nights":"OK[U","no":"OH","nobody":"OH]C^G","nothing":"OBXFO","now":"OM","nowhere":"OHSDR","ocean":"HVBO","of":"BW","oh":"H","okay":"HZL","old":"HQ^","on":"CO","one":"SBO","only":"HOQG","ooh":"I","open":"H\\BO","or":"HR","orange":"HRBOV","our":"MJ","out":"M[","outside":"M[UK^","over":"HWJ","pages":"\\LVBU","party":"\\CR[G","pathway":"\\EXSL","pictures":"\\FZVJU","pieces":"\\GUBU","places":"\\QLUBU","play":"\\QL","playing":"\\QLFO","pulse":"\\BQU","queen":"ZSGO","quiet":"ZSKB[","quietest":"ZSKB[BU[","radio":"RL^GH","rain":"RLO","range":"RLOV","read":"RD^","ready":"RD^G","real":"RGQ","really":"RFQG","reason":"RGUBO","red":"RD^","reflections":"RFWQDZVBOU","remember":"RFPDP]J","return":"RF[JO","returning":"RF[JOFO","rhythm":"RFXBP","ride":"RK^","right":"RK[","rise":"RKU","rises":"RKUBU","rising":"RKUFO","river":"RFWJ","road":"RH^","roads":"RH^U","room":"RIP","round":"RMO^","run":"RBO","running":"RBOFO","said":"UD^","sand":"UEO^","say":"UL","says":"UDU","sea":"UG","seconds":"UDZBO^U","see":"UG","seeing":"UGFO","seen":"UGO","send":"UDO^","sending":"UDO^FO","set":"UD[","sets":"UD[U","setting":"UD[FO","settle":"UD[BQ","shadow":"VE^H","shadows":"VE^HU","shapes":"VL\\U","share":"VDR","she":"VG","she'd":"VG^","shine":"VKO","shines":"VKOU","shining":"VKOFO","shoreline":"VHRQKO","should":"VI^","shouldn't":"VI^O[","signals":"UF_OBQU","silence":"UKQBOU","silent":"UKQBO[","silver":"UFQWJ","simply":"UFP\\QG","sing":"UFO","singing":"UFOFO","sky":"UZK","sleep":"UQG\\","sleeping":"UQG\\FO","slow":"UQH","slowly":"UQHQG","smile":"UPKQ","smiles":"UPKQU","so":"UH","soft":"UCW[","softly":"UHW[QG","somebody":"UBP]C^G","someone":"UBPSBO","something":"UBPXFO","sometimes":"UBP[KPU","somewhere":"UBPSDR","song":"UHO","songs":"UHOU","soon":"UIO","soul":"UHQ","sound":"UMO^","sounds":"UMO^U","spring":"U\\RFO","stand":"U[EO^","standing":"U[EO^FO","star":"U[CR","stars":"U[CRU","start":"U[CR[","starting":"U[CR[FO","station":"U[LVBO","stay":"U[L","staying":"U[LFO","stays":"U[LU","steady":"U[D^G","still":"U[FQ","stop":"U[C\\","stopping":"U[C\\FO","stories":"U[HRGU","storm":"U[HRP","story":"U[HRG","stranger":"U[RLOVJ","strangers":"U[RLOVJU","stream":"U[RGP","street":"U[RG[","streets":"U[RG[U","strong":"U[RHO","summer":"UBPJ","sun":"UBO","sunshine":"UBOVKO","sweet":"USG[","take":"[LZ","taken":"[LZBO","talk":"[HZ","tears":"[FRU","tell":"[DQ","tells":"[DQU","tender":"[DO^J","that":"XE[","that's":"XE[U","the":"XB","theatre":"XGB[J","their":"XDR","them":"XDP","there":"XDR","these":"XGU","they":"XL","they'll":"XLQ","they're":"XLR","they've":"XLW","things":"XFOU","think":"XFOZ","thinking":"XFOZFO","this":"XFU","those":"XHU","thought":"XH[","thoughts":"XH[U","thousand":"XMUBO^","three":"XRG","through":"XRI","thunder":"XBO^J","time":"[KP","times":"[KPU","to":"[B","today":"[B^L","together":"[B_DXJ","told":"[HQ^","tomorrow":"[BPCRH","tonight":"[BOK[","touch":"[BV","train":"[RLO","trains":"[RLOU","treasure":"[RDVJ","trees":"[RGU","turn":"[JO","turning":"[JOFO","two":"[I","under":"BO^J","underneath":"BO^JOGX","up":"B\\","us":"BU","verse":"WJU","violet":"WKBQF[","voice":"WNU","voices":"WNUBU","vowels":"WMBQU","wait":"SL[","waiting":"SL[FO","wake":"SLZ","waking":"SLZFO","walk":"SHZ","walking":"SHZFO","want":"SCO[","wanted":"SCO[B^","wants":"SCO[U","warm":"SHRP","was":"SCU","watch":"SCV","watching":"SCVFO","water":"SH[J","we":"SG","we'd":"SG^","we'll":"SGQ","we're":"SJ","we've":"SGW","welcome":"SDQZBP","well":"SDQ","were":"SJ","what":"SB[","what's":"SB[U","when":"SDO","where":"SDR","which":"SFV","whispered":"SFU\\J^","white":"SK[","who":"YI","why":"SK","wild":"SKQ^","wind":"SFO^","window":"SFO^H","wings":"SFOU","winter":"SFO[J","wish":"SFV","wishes":"SFVFU","wishing":"SFVFO","with":"SFX","without":"SFXM[","won't":"SHO[","wood":"SI^","word":"SJ^","words":"SJ^U","world":"SJQ^","would":"SI^","wouldn't":"SI^O[","yeah":"TE","years":"TFRU","yellow":"TDQH","yes":"TDU","yesterday":"TDU[J^L","yet":"TD[","you":"TI","you'll":"TIQ","you're":"THR","you've":"TIW","young":"TBO","your":"THR","yours":"TIRU"}};
  const names = model.labels;
  const phoneId = Object.fromEntries(names.map((name, i) => [name, i]));
  const sampleHz = 8000, fftSize = 256, bands = 22, features = 28;
  const hiddenSize = model.hidden, classes = names.length;
  const unpack = data => Float32Array.from(data, x => x * 0.001);
  const w1 = unpack(model.w1), b1 = unpack(model.b1), w2 = unpack(model.w2), b2 = unpack(model.b2);
  const limit = (n, low, high) => Math.min(high, Math.max(low, n));
  const vowels = new Set(names.slice(1, 14));
  const vowelId = names.map(name => vowels.has(name));

  const english = [
    ['eigh','ey'],['ough','ow'],['tion','sh ah ng'],['sion','sh ah ng'],['tch','sh'],['sch','s k'],['igh','ay'],['dge','sh'],['ear','er'],['eer','ih r'],['oo','uw'],['ee','iy'],['ea','iy'],['oe','ow'],['oa','ow'],['ou','aw'],['ow','aw'],['oi','oy'],['oy','oy'],['ai','ey'],['ay','ey'],['au','ow'],['aw','ow'],['ph','f'],['th','th'],['sh','sh'],['ch','sh'],['ng','ng'],['ck','k'],['kn','ng'],['wr','r'],['wh','w'],['qu','k w'],['ew','uw'],['ar','aa r'],['or','ow r'],['ir','er'],['ur','er']
  ];
  const french = [
    ['eaux','ow'],['eau','ow'],['aient','eh'],['tion','s y ow ng'],['ill','iy y'],['oin','w eh ng'],['ain','eh ng'],['ein','eh ng'],['ien','y eh ng'],['aux','ow'],['ais','eh'],['ait','eh'],['eur','er r'],['ph','f'],['th','t'],['gn','ng y'],['ch','sh'],['qu','k'],['ou','uw'],['oi','w aa'],['on','ow ng'],['om','ow ng'],['an','aa ng'],['am','aa ng'],['en','aa ng'],['in','eh ng'],['un','ah ng'],['eu','er'],['œu','er'],['au','ow'],['ai','eh'],['ei','eh'],['ui','w iy'],['gu','g'],['ge','sh']
  ];
  const romance = [['ch','sh'],['ll','y'],['gn','ng y'],['ny','ng y'],['nh','ng y'],['lh','l y'],['qu','k'],['ph','f'],['rr','r'],['sh','sh'],['au','aw'],['eu','eh w'],['ei','eh y'],['oi','oy'],['ie','y eh'],['ia','y aa'],['ou','ow'],['ue','w eh'],['ai','ay'],['ão','aw ng']];
  const letter = {a:'aa',e:'eh',i:'iy',o:'ow',u:'uw',b:'b',c:'k',d:'d',f:'f',g:'g',h:'h',j:'sh',k:'k',l:'l',m:'m',n:'ng',p:'p',q:'k',r:'r',s:'s',t:'t',v:'f',w:'w',x:'k s',y:'y',z:'s','é':'ey','è':'eh','ê':'eh','ë':'eh','à':'aa','â':'aa','ã':'aa ng','á':'aa','í':'iy','ï':'iy','î':'iy','ó':'ow','ô':'ow','ö':'er','ú':'uw','û':'uw','ü':'uw','ç':'s','ñ':'ng y','œ':'er','ä':'eh','ß':'s'};
  const koreanInitial=['k','k','ng','t','t','r','m','p','p','s','s','','sh','sh','sh','k','t','p','h'];
  const koreanVowel=['aa','eh','y aa','y eh','ah','eh','y ah','y eh','ow','w aa','w eh','w eh','y ow','uw','w ah','w eh','w iy','y uw','uw','uw iy','iy'];
  const koreanFinal=['','k','k','k','ng','ng','ng','t','l','k','m','p','l','l','p','l','m','p','p','t','t','ng','t','t','k','t','p','t'];
  const kanaRows = [ ['あいうえお',''],['かきくけこ','k'],['がぎぐげご','g'],['さしすせそ','s'],['ざじずぜぞ','s'],['たちつてと','t'],['だぢづでど','d'],['なにぬねの','ng'],['はひふへほ','h'],['ばびぶべぼ','b'],['ぱぴぷぺぽ','p'],['まみむめも','m'],['らりるれろ','r'],['ぁぃぅぇぉ',''] ];
  const kana = {'ん':'ng','を':'ow','や':'y aa','ゆ':'y uw','よ':'y ow','ゃ':'y aa','ゅ':'y uw','ょ':'y ow','わ':'w aa','ゔ':'f uw'};
  for(const [row, onset] of kanaRows) Array.from(row).forEach((ch,i)=>{kana[ch]=(onset+' '+['aa','iy','uw','eh','ow'][i]).trim();});
  Object.assign(kana,{'し':'sh iy','ち':'sh iy','つ':'t s uw','じ':'sh iy','ふ':'f uw'});
  function languageOf(text, choice) {
    const requested = String(choice || '').toLowerCase().split(/[-_]/)[0];
    const aliases = {français:'fr',english:'en',anglais:'en',coréen:'ko',korean:'ko',japonais:'ja',espagnol:'es',portugais:'pt',italien:'it',allemand:'de'};
    if(requested && requested!=='auto') return aliases[requested]||requested;
    const value = ' '+text.toLowerCase().replace(/[^\p{L}]+/gu,' ')+' ';
    if(/[àçœèéêù]/i.test(text) || /\b(je|tu|nous|vous|dans|avec|pourquoi|sans|tes|des|une|mon|suis|sous|amour|nuit)\b/i.test(value)) return 'fr';
    if(/\b(que|con|por|eres|corazon|corazón|estoy|yo|para|porque)\b/i.test(value)) return 'es';
    if(/\b(não|estou|você|minha|meu)\b/i.test(value)) return 'pt';
    return 'en';
  }
  function latinPhones(word, lang) {
    word=word.toLowerCase().replace(/[’‘]/g,"'");
    const latinLang = ['fr','es','pt','it','de'].includes(lang)?lang:'en';
    if(latinLang==='en' && Object.prototype.hasOwnProperty.call(model.lex,word)) return Array.from(model.lex[word],c=>c.charCodeAt(0)-65);
    word=word.replace(/'/g,'');
    if(latinLang==='fr') {
      word=word.replace(/(?:er|ez)$/,'é');
      if(word.length>3) word=word.replace(/(?:es|e|[stdxp])$/,'');
    }
    let magicE=latinLang==='en' && /[aeiou][^aeiouwxy]e$/.test(word);
    if(magicE) word=word.slice(0,-1);
    const rules=latinLang==='fr'?french:(latinLang==='en'?english:romance);
    const result=[];
    for(let i=0;i<word.length;){
      const part=rules.find(([key])=>word.startsWith(key,i));
      if(part){result.push(...part[1].split(' '));i+=part[0].length;continue;}
      const ch=word[i],next=word[i+1]||'';let sound=letter[ch]||'';
      if(ch==='c' && /^[ieéèêy]/.test(next)) sound='s';
      if(ch==='g' && /^[ieéèêy]/.test(next) && ['fr','en','it'].includes(latinLang)) sound='sh';
      if(ch==='h' && ['fr','es','pt','it'].includes(latinLang)) sound='';
      if(ch==='y' && (i>0||!next)) sound='iy';
      if(latinLang==='en') {
        if('aeiou'.includes(ch)) sound=magicE&&i===word.length-2?({a:'ey',e:'iy',i:'ay',o:'ow',u:'uw'}[ch]):({a:'ae',e:'eh',i:'ih',o:'aa',u:'ah'}[ch]);
        if(ch==='e' && !next && word.length>3) sound='';
      }
      if(sound)result.push(...sound.split(' '));
      i++;
    }
    return result.filter((p,i)=>i===0||result[i-1]!==p).map(p=>phoneId[p]);
  }
  function sequence(line, lang){
    const phones=[];let unknown=0;
    const pieces=String(line).normalize('NFC').match(/[\p{Script=Latin}'’]+|[\p{L}\p{N}]/gu)||[];
    for(const piece of pieces){
      let code=piece.codePointAt(0);
      if(/[\p{Script=Latin}]/u.test(piece)){phones.push(...latinPhones(piece,lang));continue;}
      let phonetic='';
      if(code>=0xac00&&code<=0xd7a3){const syll=code-0xac00;phonetic=[koreanInitial[Math.floor(syll/588)],koreanVowel[Math.floor(syll/28)%21],koreanFinal[syll%28]].filter(Boolean).join(' ');}
      else {
        if(code>=0x30a1&&code<=0x30f6)code-=0x60;
        phonetic=kana[String.fromCodePoint(code)]||'';
      }
      if(!phonetic){unknown++;continue;}
      phones.push(...phonetic.split(' ').map(p=>phoneId[p]));
    }
    return {phones,unknown};
  }

  // Analysis is local and level-normalised. Band energies and derivatives must
  // use the same definitions as the miniature classifier's training features.
  const reverse=new Uint16Array(fftSize), hann=new Float32Array(fftSize), cos=new Float32Array(fftSize/2), sin=new Float32Array(fftSize/2);
  for(let i=0;i<fftSize;i++){
    let a=i,r=0;for(let j=0;j<8;j++){r=(r<<1)|(a&1);a>>=1;}reverse[i]=r;
    hann[i]=.5-.5*Math.cos(2*Math.PI*i/(fftSize-1));
    if(i<fftSize/2){cos[i]=Math.cos(2*Math.PI*i/fftSize);sin[i]=-Math.sin(2*Math.PI*i/fftSize);}
  }
  const mel=f=>1127*Math.log(1+f/700), inv=m=>700*(Math.exp(m/1127)-1);
  const edges=Array.from({length:bands+2},(_,i)=>inv(mel(65)+(mel(3950)-mel(65))*i/(bands+1)));
  const filters=Array.from({length:bands},(_,i)=>{
    const weights=[], bins=[];let total=0;
    for(let bin=0;bin<=fftSize/2;bin++){const hz=bin*sampleHz/fftSize;const weight=Math.max(0,Math.min((hz-edges[i])/(edges[i+1]-edges[i]),(edges[i+2]-hz)/(edges[i+2]-edges[i+1])));if(weight>0){weights.push(weight);bins.push(bin);total+=weight;}}
    return {weights:Float32Array.from(weights,w=>w/total),bins:Uint16Array.from(bins)};
  });
  function downsample(input, rate){
    if(rate===sampleHz)return input;
    const ratio=rate/sampleHz, result=new Float32Array(Math.floor(input.length/ratio));
    for(let i=0;i<result.length;i++){
      const start=i*ratio, end=(i+1)*ratio;let value=0;
      for(let j=Math.floor(start);j<Math.ceil(end)&&j<input.length;j++) value+=(input[j]||0)*(Math.min(j+1,end)-Math.max(j,start));
      result[i]=value/ratio;
    }
    return result;
  }
  const related=[['aa','ah','ae'],['eh','ey','ae'],['iy','ih','ey'],['uw','ow','oy'],['ay','aa','ey'],['aw','aa','ow'],['sh','s','f','th'],['m','ng','l'],['r','er','l'],['w','uw'],['y','iy'],['g','k','d'],['b','p'],['d','t']];
  const neighbours=names.map((p,i)=>[...new Set(related.filter(group=>group.includes(p)).flat().map(x=>phoneId[x]).filter(x=>x!==i))]);
  function probabilities(samples,hop,progress){
    const count=Math.floor(samples.length/hop)+1;
    const feat=new Float32Array(count*features), energy=new Float32Array(count);
    const re=new Float32Array(fftSize),im=new Float32Array(fftSize),power=new Float32Array(fftSize/2+1);
    let peak=0;
    for(let t=0;t<count;t++){
      const start=t*hop-(fftSize>>1),offset=t*features;
      im.fill(0);
      for(let j=0;j<fftSize;j++){const v=samples[start+j]||0;re[reverse[j]]=v*hann[j];peak=Math.max(peak,Math.abs(v));}
      for(let len=2;len<=fftSize;len<<=1){
        const half=len>>1,step=fftSize/len;
        for(let base=0;base<fftSize;base+=len){
          for(let k=0;k<half;k++){
            const a=base+k,b=a+half,c=cos[k*step],s=sin[k*step],br=re[b]*c-im[b]*s,bi=re[b]*s+im[b]*c;
            re[b]=re[a]-br;im[b]=im[a]-bi;re[a]+=br;im[a]+=bi;
          }
        }
      }
      for(let j=0;j<power.length;j++)power[j]=re[j]*re[j]+im[j]*im[j];
      let max=1e-12,mean=0;
      for(let b=0;b<bands;b++){
        const {weights,bins}=filters[b];let sum=0;for(let j=0;j<weights.length;j++)sum+=weights[j]*power[bins[j]];
        feat[offset+b]=sum;max=Math.max(max,sum);
      }
      energy[t]=Math.log(max);const floor=Math.max(1e-10,max*.00003);
      for(let b=0;b<bands;b++){feat[offset+b]=Math.log(Math.max(floor,feat[offset+b]));mean+=feat[offset+b]/bands;}
      for(let b=0;b<bands;b++)feat[offset+b]=(feat[offset+b]-mean)*.29;
      if((t & 511)===0)progress(.04+.29*t/count);
    }
    if(peak<.00005) return null;
    const sorted=energy.slice().sort(),ref=sorted[Math.floor(.9*(count-1))],deltaSteps=Math.max(1,Math.round(.04*sampleHz/hop));
    const emissions=new Float32Array(count*classes), hidden=new Float32Array(hiddenSize), logits=new Float32Array(classes), activity=new Float32Array(count);
    for(let t=0;t<count;t++){
      const off=t*features,lo=Math.max(0,t-deltaSteps)*features,hi=Math.min(count-1,t+deltaSteps)*features;
      for(let j=0;j<5;j++){let v=0;for(let k=j*4;k<j*4+4;k++)v+=feat[hi+k]-feat[lo+k];feat[off+bands+j]=.75*limit(v*.25,-2,2);}
      const level=limit((energy[t]-ref)*.25,-3,1);feat[off+features-1]=level;
      for(let h=0;h<hiddenSize;h++){let v=b1[h];const start=h*features;for(let j=0;j<features;j++)v+=feat[off+j]*w1[start+j];hidden[h]=Math.max(0,v);}
      let top=-Infinity;
      for(let c=0;c<classes;c++){let v=b2[c];const start=c*hiddenSize;for(let j=0;j<hiddenSize;j++)v+=hidden[j]*w2[start+j];logits[c]=v;top=Math.max(top,v);}
      let total=0;for(let c=0;c<classes;c++){logits[c]=Math.exp(Math.max(-22,logits[c]-top));total+=logits[c];}
      const start=t*classes, pgap=logits[0]/total;
      const topVocal=Math.max(...logits.subarray(1))/total;
      activity[t]=limit((1-pgap)*Math.max(.05,Math.min(1,1+level*.38)),.01,.99);
      for(let c=1;c<classes;c++){
        let similar=0;for(const k of neighbours[c])similar=Math.max(similar,logits[k]);
        const p=(.77*logits[c]+.23*similar)/total;
        emissions[start+c]=Math.max(-7.3,Math.log(p+.0004));
      }
      // A between-line state must accommodate an instrumental break even when
      // its timbre falls near a phonetic class in the small acoustic model.
      emissions[start]=Math.log(Math.max(pgap,topVocal*(level< -1.5?.6:.15),.012));
      if((t & 511)===0)progress(.34+.23*t/count);
    }
    return {emissions,activity,count};
  }
  function path(states, frameInfo, secondsPerFrame, wordTotal, trace, progress) {
    const {emissions,activity,count}=frameInfo, length=states.length;
    const units=Float64Array.from(states,s=>s.id===0?1.5:vowelId[s.id]?1.7:1),positions=new Float64Array(length);
    let totalUnits=0;for(let s=0;s<length;s++){positions[s]=totalUnits+units[s]/2;totalUnits+=units[s];}
    const base=limit(count*secondsPerFrame/(totalUnits*1.1),.065,.27);
    const stay=new Float32Array(length),next=new Float32Array(length);
    for(let s=0;s<length;s++){
      const stop=states[s].id===0?limit(secondsPerFrame/(s===0||s===length-1?1.4:.45),.007,.60):limit(secondsPerFrame/(base*units[s]),.035,.85);
      stay[s]=Math.log(1-stop);next[s]=Math.log(stop);
    }
    let totalActivity=0;const guide=new Float32Array(count);
    for(let t=0;t<count;t++){totalActivity+=.002+Math.max(0,activity[t]-.20)**1.6;guide[t]=totalActivity;}
    const width=Math.min(length,Math.max(55,Math.min(271,Math.ceil(length*.61))));
    const back=trace?new Uint8Array(count*width):null, lower=trace?new Int32Array(count):null;
    const neg=-1e18;let before=new Float64Array(length),curr=new Float64Array(length),prevMin=0,prevMax=0;
    before.fill(neg);before[0]=0;let centre=0;
    for(let t=0;t<count;t++){
      const expected=guide[t]/totalActivity*totalUnits;
      while(centre<length-1&&positions[centre]<expected)centre++;
      let low=Math.max(0,Math.min(length-width,centre-(width>>1)));
      if(t===0)low=0;
      const high=Math.min(length-1,low+width-1),off=t*classes,traceOff=t*width-low;
      if(trace)lower[t]=low;
      for(let s=low;s<=high;s++){
        let best=s>=prevMin&&s<=prevMax?before[s]+stay[s]:neg,move=0;
        if(s-1>=prevMin&&s-1<=prevMax){const val=before[s-1]+next[s-1];if(val>best){best=val;move=1;}}
        if(s>=2&&s-2>=prevMin&&s-2<=prevMax){
          const skipped=states[s-1];
          if(skipped.id===0||(!skipped.required&&!vowelId[skipped.id])){
            const val=before[s-2]+next[s-2]-(skipped.id===0?.37:2.55);
            if(val>best){best=val;move=2;}
          }
        }
        const distance=Math.abs(positions[s]-expected)/totalUnits;
        const guideCost=wordTotal>2?Math.max(0,distance-.13)*.75:0;
        curr[s]=best+emissions[off+states[s].id]-guideCost;
        if(trace)back[traceOff+s]=move;
      }
      [curr,before]=[before,curr];prevMin=low;prevMax=high;
      if((t & 511)===0)progress(t/count);
    }
    const score=before[length-1];if(score< -1e15)return null;
    if(!trace)return {score};
    const starts=new Array(wordTotal).fill(null),ends=new Array(wordTotal).fill(null);
    let used=0,hits=0,gapDiff=0,state=length-1;
    for(let t=count-1;t>=0;t--){
      const st=states[state];
      if(st.id!==0){
        starts[st.line]=t*secondsPerFrame; if(ends[st.line]===null)ends[st.line]=Math.min(count*secondsPerFrame,(t+1)*secondsPerFrame);
        const off=t*classes;let strongest=-Infinity;for(let c=1;c<classes;c++)strongest=Math.max(strongest,emissions[off+c]);
        const val=emissions[off+st.id];if(val>=strongest-1.35)hits++;gapDiff+=val-emissions[off];used++;
      }
      if(t>0){const slot=state-lower[t];if(slot<0||slot>=width)return null;state-=back[t*width+slot];if(state<0)return null;}
    }
    return {score,starts,ends,used,hitRate:hits/Math.max(1,used),gapDiff:gapDiff/Math.max(1,used)};
  }
  function rhythm(lines,info,dt){
    const {activity,count}=info,weights=lines.map(line=>Math.max(1,Array.from(line.replace(/\s/g,'')).length)**.8);
    let total=0;const sum=Float32Array.from(activity,v=>(total+=.004+Math.max(0,v-.24)**1.8));
    const allWeights=weights.reduce((a,b)=>a+b,0);let lineWeight=0,frame=0,last=-1;
    return weights.map(w=>{
      const fraction=lineWeight/allWeights;lineWeight+=w;
      // Locate a plausible vocal onset near this share of the actual active
      // signal. Gaps and instrumental lead-ins do not earn equal time shares.
      const target=fraction*total;while(frame<count-1&&sum[frame]<target)frame++;
      let best=frame,bestValue=-Infinity;const distance=Math.max(1,Math.min(Math.round(2.4/dt),Math.floor(count/allWeights*w*.24)));
      const look=Math.max(1,Math.round(.1/dt));
      for(let t=Math.max(last+1,frame-distance);t<=Math.min(count-1,frame+distance);t++){
        const before=activity[Math.max(0,t-look)],after=activity[Math.min(count-1,t+look)],v=(after-before)+after*.26-Math.abs(t-frame)/(distance+1)*.2;
        if(v>bestValue){bestValue=v;best=t;}
      }
      last=Math.min(count-1,Math.max(last+1,best));return last*dt;
    });
  }
  // Conservative fallback when phonetic evidence is weak. Only use distinct
  // islands if their count matches the supplied lines. No speech claim here.
  function phraseIslands(pcm,hop,lineCount){
    if(!lineCount)return null;
    const dt=hop/sampleHz,count=Math.ceil(pcm.length/hop),level=new Float32Array(count);
    let peak=0;
    for(let i=0;i<count;i++){
      let power=0;
      for(let j=i*hop,to=Math.min(pcm.length,j+hop);j<to;j++)power+=pcm[j]*pcm[j];
      peak=Math.max(peak,level[i]=Math.sqrt(power/hop))
    }
    const floor=level.slice().sort()[Math.floor(count*.1)];
    if(peak<.0005 || floor>peak*.065)return null;
    const threshold=Math.max(.00024,peak*.012,floor*3);
    // In a pause, a breath may clear the energy threshold before the next
    // word. Require both a distinct gap and a much louder periodic attack.
    // Keep soft pitched pickups and consonants attached to their vowel.
    function pitched(start,end){
      const last=Math.min(pcm.length,end*hop),to=Math.min(last,start*hop+sampleHz*.48);
      for(let f=start*hop;f+320<=to;f+=160){
        for(let lag=4;lag<=53;lag++){
          let cross=0,total=0;
          for(let j=0;j<100;j++){
            const x=pcm[f+2*j],y=pcm[f+2*(j+lag)];cross+=x*y;total+=x*x+y*y
          }
          if(total>1e-5 && 2*cross>total*.63)return true
        }
      }
      return false
    }
    function breathBefore(previous,start,end){
      if((previous.end-previous.start)*dt>.46 || (start-previous.end)*dt<.12 ||
         (end-start)*dt<.14)return false;
      let a=0,b=0;
      for(let f=previous.start;f<previous.end;f++)a=Math.max(a,level[f]);
      for(let f=start;f<end && (f-start)*dt<.32;f++)b=Math.max(b,level[f]);
      return a<b*.24 && !pitched(previous.start,previous.end) && pitched(start,end)
    }
    const spans=[];
    for(let i=0;i<count;){
      if(level[i]<=threshold){i++;continue}
      const start=i;
      while(i<count && level[i]>threshold)i++;
      if((i-start)*dt<.06)continue;
      const previous=spans.at(-1);
      if(previous && (start-previous.end)*dt<.46){
        if(breathBefore(previous,start,i))previous.start=start;
        previous.end=i
      }else spans.push({start,end:i});
    }
    const sustained=spans.filter(s=>(s.end-s.start)*dt>=.18);
    if(sustained.length!==lineCount)return null;
    return {times:sustained.map(s=>s.start*dt),ends:sustained.map(s=>Math.min(pcm.length/sampleHz,s.end*dt))}
  }
  function align(input,sampleRate,rawLines,language='auto',progress=()=>{}){
    const samples=input instanceof Float32Array?input:(input instanceof ArrayBuffer?new Float32Array(input):Float32Array.from(input||[]));
    const lines=Array.isArray(rawLines)?rawLines.map(line=>String(line).trim()):[];
    if(!Number.isFinite(sampleRate)||sampleRate<=0||!samples.length||!lines.length)throw Error('Ajoute un son et au moins une ligne de paroles.');
    const pcm=downsample(samples,sampleRate);const duration=pcm.length/sampleHz;
    const lang=languageOf(lines.join(' '),language);
    const pronounced=lines.map(line=>sequence(line,lang));
    const known=pronounced.reduce((n,x)=>n+x.phones.length,0),unknown=pronounced.reduce((n,x)=>n+x.unknown,0);
    const hop=160*Math.max(1,Math.ceil(duration/690));const dt=hop/sampleHz;
    progress(.02);const info=probabilities(pcm,hop,progress);
    if(!info)return {times:[],confidence:'low',reason:'silence',method:'phonetic'};
    const fallback=(reason)=>{
      const islands=phraseIslands(pcm,hop,lines.length);
      return {...(islands||{times:rhythm(lines,info,dt)}),confidence:'low',reason,method:islands?'activity':'rhythm'}
    };
    if(known>0 && known<2 && !unknown)return fallback('short-text');
    if(!known||pronounced.some(p=>!p.phones.length)||unknown>known*.47)return fallback('unsupported-phonetics');
    if(known>info.count*.92||lines.length*2>=info.count) return fallback('text-length');
    const states=[{id:0,line:-1,required:false}];
    for(let line=0;line<lines.length;line++){
      const phones=pronounced[line].phones;
      phones.forEach((id,j)=>states.push({id,line,required:j===0||j===phones.length-1}));states.push({id:0,line:-1,required:false});
    }
    progress(.58);const fit=path(states,info,dt,lines.length,true,f=>progress(.58+f*.23));
    if(!fit||fit.starts.some(x=>x===null))return fallback('insufficient-evidence');
    // Compare against a deterministic permuted pronunciation with identical
    // line lengths, gap opportunities and timing prior. A weak match remains
    // explicitly tentative. This operation never transcribes new words.
    const ids=states.filter(s=>s.id>0).map(s=>s.id);let seed=5842491;
    for(let i=ids.length-1;i>0;i--){seed=(Math.imul(seed,1664525)+1013904223)>>>0;const j=seed%(i+1);[ids[i],ids[j]]=[ids[j],ids[i]];}
    let k=0;const decoy=states.map(s=>s.id?{...s,id:ids[k++]}:s);
    const comparison=path(decoy,info,dt,lines.length,false,f=>progress(.81+f*.18));
    const specificity=comparison?(fit.score-comparison.score)/Math.max(1,fit.used):0;
    const plausible=known>=13 && known/duration>.18 && known/duration<19 && fit.hitRate>=.58 && fit.gapDiff>.23 && specificity>.17 && fit.used>=known*.72;
    if(!plausible){
      const islands=phraseIslands(pcm,hop,lines.length);
      if(islands)return {...islands,confidence:'low',reason:'distinct-passages',method:'activity'}
    }
    const times=fit.starts.map(t=>Math.max(0,Math.min(duration,t)));
    progress(1);
    return {times,ends:fit.ends,confidence:plausible?'medium':'low',reason:plausible?'acoustic-fit':known<13?'short-text':'insufficient-evidence',method:'phonetic',evidence:specificity+.23*fit.hitRate+.08*fit.gapDiff};
  }

  function transform(real, imag, inverse=false) {
    for (let i=0;i<fftSize;i++) {
      const j=reverse[i];
      if (j>i) {
        const r=real[j], v=imag[j]; real[j]=real[i]; imag[j]=imag[i]; real[i]=r; imag[i]=v
      }
    }
    for (let n=2;n<=fftSize;n*=2) {
      const half=n/2, step=fftSize/n;
      for (let base=0;base<fftSize;base+=n) for (let k=0;k<half;k++) {
        const a=base+k,b=a+half,c=cos[k*step],s=inverse ? -sin[k*step] : sin[k*step];
        const r=real[b]*c-imag[b]*s, v=real[b]*s+imag[b]*c;
        real[b]=real[a]-r; imag[b]=imag[a]-v; real[a]+=r; imag[a]+=v
      }
    }
  }

  // For a difficult mix, try a second acoustic alignment with bass, sustained
  // backing and stereo-side energy attenuated in each frequency band.
  function focusVocal(mid, side) {
    const output=new Float32Array(mid.length), half=fftSize/2;
    const real=new Float32Array(fftSize), imag=new Float32Array(fftSize);
    const sr=new Float32Array(fftSize), si=new Float32Array(fftSize), floor=new Float32Array(half+1);
    const window=Float32Array.from(hann,Math.sqrt);
    for (let start=-half;start<mid.length;start+=half) {
      for (let i=0;i<fftSize;i++) {
        real[i]=(mid[start+i] || 0)*window[i]; imag[i]=0;
        if (side) { sr[i]=(side[start+i] || 0)*window[i]; si[i]=0 }
      }
      transform(real,imag);
      if (side) transform(sr,si);
      for (let k=0;k<=half;k++) {
        const power=real[k]*real[k]+imag[k]*imag[k], wide=side ? sr[k]*sr[k]+si[k]*si[k] : 0;
        floor[k]+=(power-floor[k])*(power<floor[k] ? .18 : .014);
        const center=limit((power-.80*wide)/(power+.25*wide+1e-12),.12,1);
        const dynamic=limit(1-.8*floor[k]/(power+1e-12),.32,1);
        const gain=center*dynamic*limit((k*sampleHz/fftSize-55)/105,.08,1);
        real[k]*=gain; imag[k]*=gain;
        if (k>0 && k<half) { real[fftSize-k]*=gain; imag[fftSize-k]*=gain }
      }
      transform(real,imag,true);
      for (let j=Math.max(0,-start);j<Math.min(fftSize,mid.length-start);j++) output[start+j]+=real[j]*window[j]/fftSize
    }
    return output
  }

  function alignRecording(samples,rate,lines,lang,progress,side) {
    const first=align(samples,rate,lines,lang,p=>progress(p*.54));
    if (first.confidence==='medium' || first.reason==='silence' || (first.method!=='phonetic' && first.reason!=='insufficient-evidence')) return first;
    const mid=downsample(samples,rate);
    const focused=focusVocal(mid,side && downsample(side,rate));
    const second=align(focused,sampleHz,lines,lang,p=>progress(.56+.44*p));
    return second.confidence==='medium' || (second.evidence ?? -Infinity)>(first.evidence ?? -Infinity)+.01 ? second : first
  }
  self.AcousticAlign={align,alignRecording};
  self.addEventListener('message',event=>{
    const {type,id,samples,sampleRate,lines,language,side}=event.data||{};if(type!=='align')return;
    try{const result=alignRecording(samples,sampleRate,lines,language,progress=>self.postMessage({type:'progress',id,progress}),side);self.postMessage({type:'result',id,...result});}
    catch(e){self.postMessage({type:'error',id,message:e?.message||'L’analyse du son a échoué.'});}
  });
})();
