from lib import *
PER=.8/(math.log(10)/400)   # ELO points per goal a game (LINEUP_WEIGHT in web/src/lib/pelo.ts)
sg=lambda v,d=0:f"{v:+.{d}f}".replace("-","−")
# one player's pELO, as skaterPelo() in web/src/lib/pelo.ts
NAME="Leon Draisaitl";S,R=SKATERS[NAME],rating(NAME);F=lambda r,k:float(r[k] or 0)
gp,gs=int(float(S["gp"])),float(S["gp_shifts"] or S["gp"])
P=[("5-on-5",F(R,"ev_net")*F(R,"ev_toi")/60),("Power play",F(R,"pp")*F(R,"pp_toi")/60),("Penalty kill",F(R,"pk")*F(R,"pk_toi")/60),("Finishing",(F(R,"fin")-1)*F(S,"ixg"))]
goals=sum(v for _,v in P);pg=sum(v for _,v in P[:3])/gs+P[3][1]/gp;PE=pg*PER
half=Z*PER*math.sqrt(sum((F(R,a)*F(R,b)/60/gs)**2 for a,b in(("ev_net_se","ev_toi"),("pp_se","pp_toi"),("pk_se","pk_toi")))+(F(R,"fin_sd")*F(S,"ixg")/gp)**2)
check(PE-half>0 and P[3][1]>max(v for _,v in P[:3]) and min(v for _,v in P)>=0,f"{NAME}: pELO clearly above average, finishing the biggest part")
# Ottawa in Montréal on Dec 6 with the backup who started, and the same game with Ullmark, who started the night before
L={(r["game_id"],r["team"]):r for r in rows(OUT/"xg"/"team_lineup_strength.csv") if r["season"]==SEASON}
r1,r2=L[("2026020469","9")],L[("2026020478","9")];M=L[("2026020478","8")];G_=next(g for g in GAMES if g["game_id"]=="2026020478")
gA,gB=float(r1["gk"])*PER,float(r2["gk"])*PER;tB=float(r2["total"])*PER;tA=tB-gB+gA;sk_=tB-gB
OE,ME=float(G_["Away ELO Prior"]),float(G_["Home ELO Prior"]);mt=float(M["total"])*PER
pB=100-float(G_["Home Win %"]);lo=math.log(pB/(100-pB))+(tA-tB)*math.log(10)/400;pA=100/(1+math.exp(-lo))
check(abs(float(r1["total"])*PER-tA)<6 and gA>15 and gB<-15 and pA>52 and pB<50,"Ottawa Dec 5 and 6: same skaters, the goalie swap turns a small edge into less than 50%")
print(PE,half,goals,P,"| OTT",OE,tA,tB,gA,gB,sk_,pA,pB,"MTL",ME,mt)
def draw(g,t):
    g.base("What is player ELO?")
    if t<0:   # the still card: both goalies side by side
        g.text(110,490,"Ottawa in Montréal, December 6",38,BM,"grey")
        for i,(n,w,v,l,p,c) in enumerate((("Linus Ullmark","if he had started",gA,tA,pA,"zone"),("Samuel Ersson","who did start",gB,tB,pB,"ink"))):
            y=585+i*305;x=g.text(110,y,n,50,HS);g.text(126+x,y,w,34,B,"grey");g.text(970,y+2,sg(v),62,HB,"ink",1)
            g.rect(110,y+30,860,100,"white",1,8);g.rect(110,y+30,860,100,"line",1,8,stroke=3);g.rect(110,y+30,860*p/100,100,c,1,8)
            g.text(134,y+101,f"{p:.0f}%",70,HB,"white" if i else "ink");g.text(290,y+97,"to win",38,BM,"white" if i else "ink")
            g.text(110,y+182,f"Lineup {sg(l)}, team rating {OE:.0f}",36,BM,"text2")
        g.line(540,600,540,725,"mid",4,1,[9,8]);g.line(540,905,540,1030,"mid",4,1,[9,8]);g.text(540,1140,"dashed line: 50%",30,B,"grey",.5)
        g.note("Same skaters both times. Goalie numbers are for this one game.");return
    g.head(t,0,8.4,"Start with goals above average.",f"{NAME} this season: what he adds beyond an average player.",.8)
    a=win(t,.3,8.4)
    if a>0:
        k=560/goals;x=0
        for i,(l,v) in enumerate(P):
            y=470+i*104;t0=1.3+i*.75;o=a*e(t,t0,.4);g.text(330,y+46,l,40,BM,"text2",1,o);g.rect(360+k*x,y,max(5,k*v*e(t,t0+.1,.6)),66,"ink" if i==3 else "gm",o,6)
            ex=360+k*(x+v);g.text(ex+16,y+50,sg(v,1),46,HB,"ink",0,o);x+=v
        o=a*e(t,4.9,.4);g.line(110,900,970,900,"mid",3,o);g.text(110,985,"All together",44,HS,"ink",0,o);g.text(970,990,f"{sg(goals,1)} goals",76,HB,"ink",1,o)
        o=a*e(t,6,.4);g.text(110,1075,f"Over {gp} games",44,HS,"ink",0,o);g.text(970,1080,f"{sg(pg,2)} a game",76,HB,"ink",1,o)
        g.note(f"Through {DAY}.",a)
    g.head(t,8.4,15.2,"Then put it on the team ELO scale.",f"One goal a game is worth {PER:.0f} ELO points.",9.1)
    a=win(t,8.6,15.2)
    if a>0:
        o=a*e(t,9.4,.4);g.text(110,540,f"{pg:.2f} × {PER:.0f} =",80,HB,"grey",0,o);g.text(970,560,sg(PE),190,HB,"blue",1,a*e(t,10.3,.5));g.text(970,618,NAME,40,HS,"ink",1,a*e(t,10.3,.5))
        X=lambda v:110+(v-1480)/90*860;y=860;o=a*e(t,11.2,.5);g.line(110,y+60,970,y+60,"zone",3,o)
        for v in(1500,1525,1550): g.line(X(v),y+52,X(v),y+68,"zone",3,o);g.text(X(v),y+112,str(v),32,B,"grey",.5,o)
        q=e(t,12.2,1);g.circ(X(1500),y,20,"white",o);g.circ(X(1500),y,20,"mid",o,6);g.text(X(1500),y-48,"average team",34,BM,"grey",.5,o)
        o2=a*e(t,12.2,.3);g.rect(X(1500)+24,y-6,max(0,(X(1500+PE)-X(1500))*q-24),12,"blue",o2);g.circ(X(1500+PE*q),y,22,"blue",o2);g.text(X(1500+PE),y-48,f"with him: {1500+PE:.0f}",40,HS,"ink",.5,a*e(t,13,.4))
        g.note(f"90% range: {sg(PE-half)} to {sg(PE+half)}. All of it is above average, so he's blue.",a*e(t,11,.4))
    g.head(t,15.2,22.4,"Add up everyone who's playing tonight.","That's the lineup. It sits on top of the team's own rating.",16)
    a=win(t,15.4,22.4)
    if a>0:
        g.text(110,470,"Ottawa, with Linus Ullmark in net",40,HS,"ink",0,a)
        for j in range(18):
            o=a*e(t,16+j*.07,.3);g.circ(140+(j%9)*76,540+(j//9)*76,28,"zone",o)
        o=a*e(t,17.4,.4);g.circ(900,578,46,"ink",o);g.text(900,592,"G",42,HB,"white",.5,o);g.text(444,706,"18 skaters",36,BM,"text2",.5,a*e(t,17,.4));g.text(900,706,"Linus Ullmark",36,BM,"text2",.5,o)
        g.text(444,776,sg(sk_),70,HB,"ink",.5,a*e(t,17.2,.4));g.text(900,776,sg(gA),70,HB,"ink",.5,o)
        for i,(l,v,t0,c) in enumerate((("Team rating",f"{OE:.0f}",18.6,"text2"),("Tonight's lineup",sg(tA),19.3,"text2"),("Strength tonight",f"{OE+tA:.0f}",20.1,"ink"))):
            y=890+i*92+(14 if i==2 else 0);o=a*e(t,t0,.4)
            if i==2: g.line(110,y-66,970,y-66,"mid",3,o)
            g.text(110,y,l,44,HS if i==2 else BM,c,0,o);g.text(970,y+4,v,76 if i==2 else 62,HB,"ink",1,o)
        g.note("Against a lineup of average players. Skaters count by ice time. Rounded.",a*e(t,17,.4))
    g.head(t,22.4,31.4,"Change one player and the odds change.","On December 6 in Montréal, Ottawa's backup started instead. Same skaters.",23.2)
    a=win(t,22.6,31.4)
    if a>0:
        q=e(t,25,.8)
        for i,(n,v,al,dx) in enumerate((("Linus Ullmark",gA,1-.72*q,0),("Samuel Ersson",gB,q,(1-q)*90))):
            y=540+i*104;g.circ(142+dx,y-14,32,"ink" if i else "gm",a*al);g.text(142+dx,y-2,"G",32,HB,"white",.5,a*al);g.text(196+dx,y,n,44,HS,"ink",0,a*al);g.text(970,y+4,sg(v),60,HB,"ink",1,a*al)
            if i==0 and q>.5: g.line(190,y-14,196+g.wid(n,HS,44)+8,y-14,"ink",4,a*(q-.5)*2)
        o=a*e(t,23.6,.4);g.text(110,775,"Lineup",42,BM,"text2",0,o);g.text(970,780,sg(lerp(tA,tB,e(t,26.2,.8))),62,HB,"ink",1,o);g.text(110,850,"Team rating",42,BM,"text2",0,o);g.text(970,855,f"{OE:.0f}",62,HB,"ink",1,o)
        o2=a*e(t,28.8,.4);g.text(196+g.wid("Team rating",BM,42)-60,850,"doesn't move",36,HS,"grey",0,o2)
        p=lerp(pA,pB,e(t,26.8,1));o=a*e(t,24.2,.5);g.text(110,960,"Ottawa's win chance",42,HS,"ink",0,o);w=860*p/100;g.rect(110,990,w-3,96,"ink",o,8);g.rect(110+w+3,990,860-w-3,96,"zone",o,8);g.text(134,1058,f"{p:.0f}%",66,HB,"white",0,o);g.line(540,972,540,1104,"mid",4,o,[9,8]);g.text(540,1140,"50%",30,B,"grey",.5,o)
        g.note("First, the same game with Ullmark in net. Goalie numbers are for this one game.",a*e(t,24.2,.4))
    g.head(t,31.4,38,"The team isn't blamed for who's missing.","The result is judged against that night's lineup, so a rest day or an injury doesn't sink the rating.",32.2)
    a=win(t,31.6,38)
    if a>0:
        for i,(n,d,c) in enumerate((("Team ELO","What the players don't explain: coaching, system, everything our ratings miss",0),("Tonight's lineup","Every skater and the goalie, added up",0),("Win chance","Both teams' totals, plus home ice",1))):
            y=510+i*215;t0=32.6+i*.9;o=a*e(t,t0,.5);dy=(1-e(t,t0,.5))*24;g.rect(110,y+dy,860,182,"ink" if c else "white",o,16)
            if not c: g.rect(110,y+dy,860,182,"line",o,16,stroke=3)
            g.text(146,y+66+dy,n,54,HB,"white" if c else "ink",0,o);g.para(146,y+112+dy,d,33,B,"white" if c else "text2",790,42,o)
            if i: g.circ(540,y-16+dy,27,"ice",o);g.text(540,y-1+dy,"+" if i==1 else "=",44,HB,"ink",.5,o)
    g.end(t,38,"pELO","What one player adds to his team's strength, in the same points as team ELO.","greyareahockey.com/model/pelo")
run(draw,43,"pelo")
