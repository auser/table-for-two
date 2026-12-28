// Small, original food illustrations for the menu categories.
function picture(type, i) {
 const paper=['#f5d4b6','#d7e5d2','#fae5b4','#d6e8eb','#f4d6d3','#e7e0cf','#dae4c7','#fcdeb9','#dbe1ee','#ffe7bd'][i%10];
 const red='#d54c2e', blue='#244d61',dark='#303d3b',white='#fff9e9',green='#376345';
 const el=(d,c,a='')=>'<path d="'+d+'" fill="'+c+'" '+a+'/>';
 const oval=(x,y,w,h,c,a='')=>'<ellipse cx="'+x+'" cy="'+y+'" rx="'+w+'" ry="'+h+'" fill="'+c+'" '+a+'/>';
 const line=(d,c,w=2)=>el(d,'none','stroke="'+c+'" stroke-width="'+w+'" stroke-linecap="round"');
 const repeat=(n,f)=>Array.from({length:n},(_,j)=>f(j)).join('');
 const at=(x,y,r,s,v)=>'<g transform="translate('+x+' '+y+') rotate('+r+') scale('+s+')">'+v+'</g>';
 const seeds=(x,y)=>repeat(13,j=>oval(x+j*6,y+Math.cos(j*92)*9,1.9,.9,j%3?white:dark));
 const leaf=el('M0 0 Q-34 -7 -44 -44 Q3 -41 0 0',green)+line('M-2 -3L-34 -34 M-13 -14L-12 -26 M-20 -21L-33 -21','#94b579',1.3);
 const plate=oval(0,31,130,48,'#33230e','opacity=".14"')+oval(0,20,135,55,blue)+oval(0,14,138,54,white)+oval(0,14,132,49,'none','stroke="'+blue+'" stroke-width="3"')+oval(0,14,110,39,'#e7eddf','stroke="'+blue+'" stroke-width="1.5"')+repeat(48,j=>at(121*Math.cos(j*Math.PI/24),14+44*Math.sin(j*Math.PI/24),j*7.5,1,oval(0,0,3.2,1.6,blue)));
 const salmon=el('M-70 -9 Q-47 -20 62 -19 L77 -10 L76 14 Q66 25 -64 23L-75 13Z','#94412c')+el('M-74 -7 Q-55 -25 58 -23 L77 -9 Q61 5 -67 8Z','#ff9260')+el('M-67 8Q39 5 77 -9L76 9Q52 21 -66 21Z','#ee6840')+repeat(6,j=>line('M'+(-56+21*j)+' '+(-15-Math.min(7,j*3))+' q-5 10 13 '+(22-j)+' l-1 13','#ffcf94',3.2))+seeds(-40,-9);
 const slice=el('M-36 -6L-5 -23Q26 -21 39 -8L37 8L7 22L-37 9Z','#ce5134')+el('M-37 -7L-6 -24Q24 -21 39 -9L8 9Z','#ff8659')+repeat(4,j=>line('M'+(-27+j*8)+' '+(-12-j*3)+' q12 12 36 13l-1 14','#ffe2bc',2.8));
 const cucumber=oval(0,0,16,10,green)+oval(0,-4,16,10,'#bbd493','stroke="#477650" stroke-width="2"')+repeat(6,j=>at(0,-4,j*60,1,oval(0,-4,1.2,2,white)));
 const chicken=el('M-19 5L-18 -10Q-14 -19 3 -17L18 -10L21 7L10 15L-10 16Z','#964626')+el('M-18 -8L-6 -20L9 -18L20 -8L13 3L-10 5Z','#e4903a')+line('M-9 -14L-6 -2 M3 -16L8 -4','#813623',4)+line('M-14 -9L-12 -5 M13 -10L15 -8','#ffce73',2.5);
 const stick=line('M-84 -1H105','#a97432',5)+repeat(4,j=>at(j*37-53,0,j%2?11:-6,1,chicken));
 const rice=oval(0,0,48,24,'#e9ddbf')+oval(0,-6,47,23,white)+repeat(42,j=>at(Math.cos(j*17)*39*Math.sqrt(j/42),Math.sin(j*17)*17*Math.sqrt(j/42)-6,17*j,1,oval(0,0,3.1,1.2,'#ebdfc7')));
 const bowl=oval(3,64,90,12,'#46271b','opacity=".15"')+el('M-43 50L-40 65Q0 81 40 65L43 50Z',blue)+el('M-111 -19 Q-105 62 0 64Q105 62 111 -19Z',white)+el('M-109 -5Q0 57 109 -5L104 10Q0 65 -104 10Z',red)+line('M-92 26Q0 74 92 26',blue,3)+oval(0,-17,112,38,white,'stroke="'+blue+'" stroke-width="2"')+oval(0,-15,103,31,'#c97732')+oval(0,-11,101,27,'#efa949')+
 repeat(6,j=>line('M-88 '+(-14+j*3)+' q18 -18 51 0t51 0t55 0l20 -4','#fff2c0',2.5))+
 repeat(3,j=>at(-42+j*29,-17+j*3,-23,.66,el('M-32 -10L15 -18L32 3L-18 12Z','#b7784b')+el('M-32 -14L14 -22L32 0L-19 8Z','#ffe1ae')+line('M-22 -10L-10 0M-12 -14L1 -3M-2 -16L9 -6','#e5bb8e',2)))+
 repeat(3,j=>at(57,-17,15+j*35,.65,leaf))+repeat(10,j=>oval(Math.sin(j*21)*62,Math.cos(j*9)*7-2,4,2,'none','stroke="#54754a" stroke-width="2"'))+
 line('M-74 -12L64 -89 M-52 -12L84 -86',dark,5)+repeat(3,j=>line('M'+(-70+j*23)+' -51q-9 -8 0 -15t0 -17',white,3));
 let food=type==='pho'?bowl:plate+(type==='skewer'?at(-8,-3,-15,1,stick)+at(11,26,-15,1,stick):type==='raw'?at(-22,4,5,1.25,leaf)+at(-8,6,45,1.1,leaf)+repeat(5,j=>at(-58+j*27,21-j*6,-6,1,slice))+repeat(3,j=>at(46+j*12,29-j*3,0,.84,cucumber)):type==='thai'?at(44,-11,0,1,rice)+at(-26,19,-13,.95,salmon)+repeat(4,j=>at(-83+j*9,-1-j*4,20,1,oval(0,0,11,6,'#eb6c24','stroke="#f8962d" stroke-width="2"'))):at(11,0,-10,.98,salmon)+repeat(3,j=>at(-52+j*15,29-j*3,-9,1,cucumber)));
 if(type==='other')food=plate+at(0,5,0,1,rice)+repeat(3,j=>at(-50+j*12,24-j*2,-9,1,cucumber));
 return '<div class="art" style="background:'+paper+'"><svg viewBox="-200 -100 400 200" aria-hidden="true">'+
 at(-144,53,-12,1,line('M-80 -28H27 M-80 -20H27 M-80 -12H27 M-80 -4H27 M-80 4H27 M-80 12H27 M-80 20H27 M-80 28H27',white,3))+
 (type==='pho'?'':at(104,51,-26,1,line('M-35 10H115 M-34 18H117',dark,4)))+
 at(0,0,0,1,food)+repeat(3,j=>at([-132,-151,128][j],[-49,-26,-43][j],0,[1,.55,.75][j],el('M0 -12Q1 -1 10 0Q1 2 0 12Q-1 1 -10 0Q-1 -1 0 -12',white)))+'</svg></div>';
}
