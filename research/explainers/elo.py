from lib import *
import csv
T=sorted((float(r["ELO"]),r["Abbrev"]) for r in csv.DictReader(open(V2/"simulation.csv")))
L=[(r["Date"],float(r["ELO"]),float(r["ELO Post Game"])) for r in csv.DictReader(open(V2/"team_games.csv")) if r["Team"]=="Carolina Hurricanes" and r["Game Type"]=="REG"];L.sort();print(L[0],L[-1],len(L))
EX=example_game();WJ=EX["wpg_win"]/100;s1=lambda v:f"{v:.1f}"
def draw(g,t):
    g.base("What is ELO?")
    g.head(t,0,6.4,"Every team gets one number.","1500 is average. Win more than expected and it climbs.",.8)
    a=win(t,.3,6.4)
    if a>0:
        X=lambda v:110+(v-1440)/140*860;y=930;g.line(110,y+70,970,y+70,"zone",3,a)
        for v in(1450,1500,1550): g.line(X(v),y+62,X(v),y+78,"zone",3,a);g.text(X(v),y+122,str(v),34,B,"grey",.5,a)
        g.line(X(1500),560,X(1500),y+70,"mid",3,a,[8,8]);pl=[]
        for i,(v,k) in enumerate(T):
            x=X(v);lv=0
            while any(abs(x-p)<50 and lv==q for p,q in pl): lv+=1
            pl.append((x,lv));o=a*e(t,1+i*.06,.5);yy=y+38-lv*54-(1-e(t,1+i*.06,.5))*150;ex=i in(0,31);g.circ(x,yy,24,"ink" if ex else "zone",o);g.text(x,yy+8,k,21,BS,"white" if ex else "ink",.5,o)
        g.note(f"Every team's rating, through {DAY}.",a)
    g.head(t,6.4,13.4,"Before a game, ratings become a win chance.","Home ice and tonight's lineups count too. This one was a coin flip.",7.2)
    a=win(t,6.6,13.4)
    if a>0:
        for i,(n,r) in enumerate((("Flyers",EX["phi_elo"]),("Jets",EX["wpg_elo"]))):
            x=300+i*480;o=a*e(t,7+i*.3,.5);g.text(x,540,n,54,HS,"ink",.5,o);g.text(x,670,str(r),130,HB,"ink",.5,o)
        for i,l in enumerate(("+ home ice for the Jets","+ a slightly stronger lineup for the Flyers")): g.text(540,770+i*54,l,38,BM,"text2",.5,a*e(t,8.8+i*.6,.4))
        o=a*e(t,10.2,.5);p=e(t,10.2,.8);m=110+860*(1-WJ);g.rect(m-(m-110)*p,900,(m-110)*p-2,96,"ink",o,8);g.rect(m+2,900,(970-m)*p-2,96,"zone",o,8);g.text(134,966,f"{100-round(WJ*100)}%",60,HB,"white",0,a*e(t,10.9));g.text(946,966,f"{round(WJ*100)}%",60,HB,"ink",1,a*e(t,10.9));g.note("Flyers at Jets, December 8.",a)
    g.head(t,13.4,22,"The Jets won 4–3. Their rating went down.","The score is 40% of the update. The chances are 60%, and the Flyers had far more of them.",15.4)
    a=win(t,13.6,22)
    if a>0:
        X=lambda v:540+v*190;g.text(540,470,"Jets' rating change",34,BM,"grey",.5,a)
        for i,(l,v,c) in enumerate((("They won",EX["result"],"ink"),(f"But were outchanced, {EX['phi']} to {EX['wpg']}",EX["chances"],"gm"),("Change",EX["change"],"ink"))):
            y=545+i*205;t0=14.6+i*1.7;o=a*e(t,t0,.4);w=v*e(t,t0+.1,.8);x0,x1=sorted((X(0),X(w)))
            if i==2: g.line(110,y-52,970,y-52,"line",3,o)
            g.text(110 if v<0 else 520,y,l,40,BM if i<2 else HS,"text2" if i<2 else "ink",0 if v<0 else 1,o)
            g.rect(x0,y+24,x1-x0,84,c,o,6);g.line(X(0),y+14,X(0),y+118,"mid",3,o);g.text(X(v)+(18 if v>0 else -18),y+90,f"{v:+.1f}".replace("-","−"),66,HB,"ink",0 if v>0 else 1,a*e(t,t0+.6,.4))
        g.note(f"The Flyers gained the same {-EX['change']:.1f}. Points only change hands.",a*e(t,19))
    g.head(t,22,28.6,"One game is a nudge. A season adds up.","Carolina started high and has kept climbing.",22.8)
    a=win(t,22.2,28.6)
    if a>0:
        check(L[-1][2]>L[0][1]>1520,"Carolina started high and kept climbing");ys=[L[0][1]]+[r[2] for r in L];n=len(ys)-1;X=lambda i:190+i/n*640;Y=lambda v:1000-(v-1490)*5.6
        for v in(1500,1525,1550): g.line(190,Y(v),850,Y(v),"line" if v>1500 else "mid",3,a);g.text(172,Y(v)+11,str(v),31,B,"grey",1,a)
        p=n*cl((t-23)/3);m=int(p);q=g.c;pts=[(X(i),Y(ys[i])) for i in range(m+1)]
        if m<n: pts.append((X(p),Y(lerp(ys[m],ys[m+1],p-m))))
        q.new_path();q.move_to(*pts[0]);[q.line_to(*z) for z in pts[1:]];g.col("ink",a);q.set_line_width(8);q.set_line_join(K.LINE_JOIN_ROUND);q.stroke();g.circ(*pts[-1],14,"ink",a);g.text(1016,Y(ys[-1])+(-34),f"{ys[-1]:.0f}",84,HB,"ink",1,a*e(t,26,.4))
        g.text(190,1110,f"{n} games, Carolina Hurricanes",36,BM,"text2",0,a);g.note(f"Through {DAY}.",a)
    g.end(t,28.6,"ELO","One number for how strong a team is, updated after every game from the score and the chances.","greyareahockey.com/model/elo")
run(draw,33.8,"elo")
