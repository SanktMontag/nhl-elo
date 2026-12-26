from lib import *
import csv,glob
def sh(gid):
    r=[(float(x["x"]),float(x["y"]),float(x["xg"]),x["result"]=="G") for x in csv.DictReader(open(SHOTS/f"{gid}.csv")) if x["goalie"].split(".")[0]=="8480981" and x["result"] in "SMG" and x["state"]!="EN"]
    return r
HG={r["game_id"]:r for r in rows(PLAYERS/f"games_{SEASON}_STL.csv") if r["name"]=="Joel Hofer"};h1,h2=HG["2026020403"],HG["2026020446"]
check(h1["sog_faced"][:2]==h2["sog_faced"][:2]=="28" and h1["ga"][:1]==h2["ga"][:1]=="3" and float(h1["xga_faced"])-float(h2["xga_faced"])>.8,"Hofer: same shots and goals, one night harder")
N=[("Nov 27 at Dallas",sh(2026020403),float(h1["xga_faced"])),("Dec 2 vs Pittsburgh",sh(2026020446),float(h2["xga_faced"]))]
gm=sorted((x["date"],float(x["xga_faced"]),float(x["ga"])) for x in csv.DictReader(open(PLAYERS/f"games_{SEASON}_STL.csv")) if x["player_id"].split(".")[0]=="8480981" and x["ga"]!="")
cum=[(0,0)];xs=0
for _,x,a in gm: xs+=x;cum.append((cum[-1][0]+x-a,1.645*math.sqrt(xs)))
GS=GOALIES["Joel Hofer"];gx,gm90=float(GS["gsax"]),Z*math.sqrt(float(GS["xga_faced"]));TR=rating("Joel Hofer");tl,tm=float(TR["gk_saved_per100"]),Z*100*float(TR["gk_q_sd"]);n_=len(gm)
check(gx>gm90 and tl-tm<0<tl,"Hofer: GSAx clearly above average, Talent not clear yet")
print(len(gm),cum[-1],[(len(n[1]),sum(q[3] for q in n[1])) for n in N])
sg=lambda v:f"{v:+.1f}".replace("-","−")
def draw(g,t):
    g.base("What is GSAx?")
    g.head(t,0,7,"Same goalie. 28 shots, 3 goals, both nights.","Joel Hofer had the same save percentage twice. Were they the same game?",1.6)
    g.head(t,7,14,"One night was harder.","GSAx is the goals we'd expect on those shots, minus the goals he allowed.",7.8)
    a=win(t,.3,14)
    if a>0:
        for i,(l,S,x) in enumerate(N):
            ox=64+i*486;g.al=a*e(t,.6+i*.5,.5);m=g.rink(ox,520,5.48);g.text(ox,495,l,38,HS)
            for j,(sx,sy,q,go) in enumerate(sorted(S,key=lambda r:r[3])):
                o=e(t,1.4+i*.5+j*.05,.3)
                if sx<25:continue
                X,Y=m(sx,sy);R=(1.1+math.sqrt(q)*4.6)*5.48*(1.4-.4*o)
                if go: g.circ(X,Y,R,"ink",o);g.circ(X,Y,R,"white",o,2.5)
                else: g.circ(X,Y,R,"white",.6*o);g.circ(X,Y,R,"mid",o,2.5)
            g.al=a;v=x*e(t,7.6+i*.3,1.2);o=e(t,7.6+i*.3,.4)
            for r,(lab,val,t0) in enumerate((("expected",f"{v:.1f}",7.6),("allowed","3",9.0))):
                q=e(t,t0+i*.3,.4);g.text(ox,1010+r*62,lab,38,B,"grey",0,q);g.text(ox+290,1010+r*62,val,52,HS,"ink",1,q)
            q=e(t,10.2+i*.8,.5);g.line(ox,1092,ox+290,1092,"mid",3,q);g.text(ox,1168,"GSAx",42,HS,"ink",0,q);g.text(ox+290,1168,sg(x-3),80,HB,"ink",1,q)
        g.al=1;o=a*(1-e(t,7,.4))*e(t,2.6,.4);g.circ(76,985,11,"ink",o);g.text(98,995,"goal",29,B,"grey",0,o);g.circ(196,985,11,"mid",o,2.5);g.text(218,995,"saved or missed. Bigger is a better chance.",29,B,"grey",0,o)
        g.note("Missed shots are drawn too. The 28 counts shots on goal.",a*e(t,2.6,.4))
    g.head(t,14,22,"Add up the nights and you get a season.","The grey zone is what luck alone could do. Past it, we call it clear.",15.4)
    a=win(t,14.2,22)
    if a>0:
        X=lambda i:130+i*(720/n_);Y=lambda v:790-v*13
        for v in(-15,0,15): g.line(130,Y(v),870,Y(v),"line" if v else "mid",3,a);g.text(112,Y(v)+10,sg(v)[:-2] if v else "0",29,B,"grey",1,a)
        q=g.c;o=a*e(t,15.2,.6);q.new_path();q.move_to(X(0),Y(0))
        for i,(c,b) in enumerate(cum): q.line_to(X(i),Y(b))
        for i in range(n_,-1,-1): q.line_to(X(i),Y(-cum[i][1]))
        q.close_path();g.col("zone",.55*o);q.fill()
        p=n_*cl((t-16)/3.4);n=int(p);pts=[(X(i),Y(cum[i][0])) for i in range(n+1)]
        if n<n_: f=p-n;pts.append((X(p),Y(lerp(cum[n][0],cum[n+1][0],f))))
        if p>0:
            q.new_path();q.move_to(*pts[0]);[q.line_to(*z) for z in pts[1:]];g.col("ink",a);q.set_line_width(8);q.set_line_join(K.LINE_JOIN_ROUND);q.stroke();g.circ(*pts[-1],13,"ink",a)
        o=a*e(t,19.6,.5);g.circ(*pts[-1],16,"blue",o);g.text(1016,Y(cum[-1][0])-30,sg(cum[-1][0]),80,HB,"blue",1,o)
        g.text(130,1050,f"{n_} games",32,B,"grey",0,a);g.text(130,1130,"Joel Hofer, St. Louis",46,HS,"ink",0,a*e(t,15,.4));g.note(f"Goals saved above expected, through {DAY}. Zone is 90%.",a)
    g.head(t,22,29,"GSAx is what happened. Talent is what we expect next.","Hofer has clearly had a great season. It's too soon to call him a great goalie.",23.6)
    a=win(t,22.2,29)
    if a>0:
        for i,(l,l2,v,z,c,mx) in enumerate((("GSAx","goals saved this season",gx,gm90,"blue",36),("Talent","goals saved per 100 expected",tl,tm,"grey",12))):
            y=690+i*280;o=a*e(t,22.7+i*1.6,.5);w=g.wid(l,HS,52);g.text(110,y-68,l,52,HS,"ink",0,o);g.text(126+w,y-68,l2,33,B,"grey",0,o);g.text(970,y-62,sg(v),72,HB,c,1,o)
            X=lambda u:270+u/mx*700
            rng(g,X,y,v-z,v,v+z,c,o,e(t,23.1+i*1.6,.8),42);g.line(X(0),y-34,X(0),y+44,"mid",3,o,[8,8]);g.text(X(0),y+80,"average",29,B,"grey",.5,o)
        g.note(f"90% ranges, through {DAY}. The two use different scales.",a*e(t,23.2,.4))
    g.end(t,29,"GSAx","Goals saved above expected: how many fewer he allowed than an average goalie would have on the same shots.","greyareahockey.com/goalies")
run(draw,34,"gsax")
