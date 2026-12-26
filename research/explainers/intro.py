from lib import *
import random
# the pinned post: what the site is. About 30 seconds with the cover, so keep each scene to one idea.
R_=[(colour(float(r["ev_net"]),Z*float(r["ev_net_se"])),r["player_id"]) for r in RATINGS.values() if r["ev_net"] and float(r["ev_toi"] or 0)>=200]
N={c:sum(x==c for x,_ in R_) for c in("blue","grey","red")};T=len(R_);print(N,T)
check(N["grey"]>.75*T and N["blue"]>N["red"]>5,"most skaters can't be told from average yet")
COLS=26;_o=sorted(R_,key=lambda x:x[1]);random.Random(3).shuffle(_o);DOT=[c for c,_ in _o]
EX=example_game();SH=round(EX["share"]*100)
r1,r2=[next(r for r in rows(OUT/"xg"/"team_lineup_strength.csv") if (r["game_id"],r["team"])==k) for k in(("2026020469","9"),("2026020478","9"))]
_g=next(g for g in GAMES if g["game_id"]=="2026020478");pB=100-float(_g["Home Win %"]);pA=100/(1+math.exp(-(math.log(pB/(100-pB))+.8*(float(r1["gk"])-float(r2["gk"])))))
check(pA>52 and pB<50,"Ottawa: more than 50% with Ullmark, less with the backup")
def dots(g,t,a,y0=440):
    for i,c in enumerate(DOT):
        x=88+(i%COLS)*36.2;y=y0+(i//COLS)*23.6;o=a*e(t,.2+i*.0011,.2);q=e(t,{"blue":1.5,"red":2.7,"grey":99}[c]+(i%97)*.006,.35)
        g.circ(x,y,7.6,"zone",o*(1-q))
        if q: g.circ(x,y,7.6+2.6*q,c,a*q)
def counts(g,t,a,y=1090):
    for i,(c,l,t0) in enumerate((("blue","clearly above average",1.6),("red","clearly below",2.8),("grey","can't tell yet",3.7))):
        o=a*e(t,t0,.35);x=(64,440,1016)[i];an=1 if i==2 else 0;g.text(x,y,str(N[c]),92,HB,c,an,o);g.text(x,y+46,l,34,BM,"text2",an,o)
def draw(g,t):
    g.base("What we do")
    if t<0: dots(g,9,1,430);counts(g,9,1,1085);g.note(f"Skaters with 200+ minutes at 5-on-5, through {DAY}.");return   # the still card
    g.head(t,0,7.4,f"{T} skaters. How many can we call?","Most are too close to average to say. So we say so.",3.7)
    a=win(t,.1,7.4)
    if a>0: dots(g,t,a);counts(g,t,a);g.note(f"5-on-5 Impact, 200+ minutes, through {DAY}.",a)
    g.head(t,7.4,12.4,"Every player rating shows its range.","Blue or red when it's clear. Grey when it isn't.",7.9)
    a=win(t,7.5,12.4)
    if a>0:
        X=lambda v:540+v*430;g.line(540,440,540,1090,"mid",3,a,[8,8]);g.text(540,1140,"average",34,BM,"grey",.5,a)
        for i,(m,z,c,l) in enumerate(((.62,.32,"blue","clearly better"),(.14,.4,"grey","can't tell yet"),(-.56,.3,"red","clearly worse"))):
            y=545+i*215;o=a*e(t,8+i*.6,.35);rng(g,X,y,m-z,m,m+z,c,o,e(t,8.1+i*.6,.6),58);w=g.wid(l,HS,40);g.rect(X(m)-w/2-8,y+46,w+16,50,"ice",o);g.text(X(m),y+84,l,40,HS,c if c!="grey" else "text2",.5,o)
    g.head(t,12.4,17.8,"Did the better team win?","The Jets beat the Flyers 4\u20133. We replayed the same shots thousands of times.",12.9)
    a=win(t,12.5,17.8)
    if a>0:
        q=e(t,13.8,1);o=a*e(t,13.6,.35);g.text(110,570,"Flyers win",52,HS,"ink",0,o);g.text(970,570,"Jets win",52,HS,"grey",1,o)
        g.rect(110,610,860*SH/100*q-3,150,"ink",o,10);g.rect(110+860*SH/100+3,610,860*(1-SH/100)*q-3,150,"zone",o*e(t,14.5,.3),10)
        g.text(110,900,f"{SH*q:.0f}%",150,HB,"ink",0,o);g.text(970,900,f"{100-SH}%",150,HB,"grey",1,a*e(t,14.7,.3));g.text(110,1050,"So we call it: against the play.",56,HS,"ink",0,a*e(t,15.4,.4))
        g.note("Flyers at Jets, December 8.",a)
    g.head(t,17.8,23.2,"Who's playing tonight counts.","Players and teams are on one scale, so a goalie change moves the odds.",18.3)
    a=win(t,17.9,23.2)
    if a>0:
        for i,(n,p,c,t0) in enumerate((("Ottawa with Linus Ullmark",pA,"zone",18.8),("Ottawa with the backup",pB,"ink",20.2))):
            y=560+i*270;o=a*e(t,t0,.35);g.text(110,y,n,46,HS,"ink",0,o);g.rect(110,y+30,860,120,"white",o,8);g.rect(110,y+30,860,120,"line",o,8,stroke=3);g.rect(110,y+30,860*p/100*e(t,t0+.1,.7),120,c,o,8);g.text(136,y+116,f"{p:.0f}%",82,HB,"white" if i else "ink",0,a*e(t,t0+.4,.3));g.text(324,y+110,"to win",42,BM,"white" if i else "ink",0,a*e(t,t0+.4,.3))
        g.note("In Montréal, December 6. The backup started.",a)
    a=e(t,23.2,.5)
    if a>0:
        g.mark(64,330,190);w=g.text(64,560,"Grey ",128,HS,"ink",0,a);g.text(64+w,560,"Area",128,HS,"gm",0,a);g.text(64,640,"Hockey numbers, honestly.",58,HS,"ink",0,a*e(t,23.5,.4))
        for i,l in enumerate(("Team ELO, player ratings, xG and playoff odds","Every number explained in plain words","Updated nightly. Free. Not a betting site.")):
            o=a*e(t,24.2+i*.45,.4);g.circ(76,755+i*70,8,"ink",o);g.text(104,768+i*70,l,41,BM,"text2",0,o)
        o=a*e(t,25.8,.4);u="greyareahockey.com";g.rect(64,980,g.wid(u,BS,48)+72,104,"ink",o,16);g.text(100,1048,u,48,BS,"white",0,o)
run(draw,28.6,"intro")
