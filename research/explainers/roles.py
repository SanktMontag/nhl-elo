from lib import *
import json,csv,random
MP={r[0]:(-r[2],r[3]) for r in json.load(open(BUILD/"roles.json"))}
sk={r["player_id"]:r for r in csv.DictReader(open(PLAYERS/f"skaters_{SEASON}.csv"))}
rt={r["player_id"]:r for r in csv.DictReader(open(PLAYERS/"ratings.csv"))}
RO={};IM={}
for r in csv.DictReader(open(ROOT/"data/player_roles.csv")):
    if r["season"]==SEASON and r["player_id"] in sk:
        RO[sk[r["player_id"]]["name"]]=r["role"];q=rt.get(r["player_id"])
        if q and q["ev_net"]: IM.setdefault(r["role"],[]).append((float(q["ev_net"]),float(q["ev_net_se"]),float(sk[r["player_id"]]["toi_5v5"] or 0)))
PT=[(n,RO[n],*MP[n]) for n in RO if n in MP]
F=[("High-volume scorer","The most shots, top line, power play","Filip Forsberg"),("Slot scorer","Scores from in close","Jake Guentzel"),("Two-way forward","Power play and penalty kill","Ryan O'Reilly"),("Perimeter depth forward","Lower lines, modest scoring, few hits","Emil Heineman"),("Defensive checker","Kills penalties, starts in his own end","Phillip Danault"),("4th-line grinder","The most hits and penalties","Tanner Jeannot")]
DD=[("Offensive star D","Most ice time, shots and power play","Evan Bouchard"),("Two-way workhorse","Top four, plays every situation","Travis Sanheim"),("Puck-moving 2nd pair","Second pair, starts in the offensive end","Dmitry Orlov"),("Shutdown D","Tough matchups and penalty kill","Jonas Brodin"),("Physical stay-at-home","The most hits, no power play","Nikita Zadorov")]
for n,_,p in F+DD: check(RO.get(p)==n,f"{p} is a {n} (now {RO.get(p)})")
print(len(PT),{k:len(v) for k,v in IM.items()})
CMP=json.load(open(BUILD/"roles_compare.json"))
def draw(g,t):
    g.base("What are player roles?")
    if t<0:   # the still card: all six forward roles
        for i,(n,d,p) in enumerate(F):
            y=402+i*133;g.rect(64,y,952,118,"white",1,14);g.rect(64,y,952,118,"line",1,14,stroke=3);g.text(94,y+54,n,46,HB);g.text(94,y+98,d,31,B,"text2");g.text(988,y+52,p,33,HS,"gm",1)
        g.note("Examples from this season. A best fit, not a rating.");return
    g.head(t,0,7,"Two forwards. Two different jobs.","Where each ranks among NHL forwards this season. Further right means more of it.",.9)
    a=win(t,.3,7)
    if a>0:
        X=lambda v:110+v/100*860
        g.circ(122,440,15,"ink",a);g.text(148,453,"Filip Forsberg",40,HS,"ink",0,a);g.circ(522,440,13,"mid",a,6);g.text(548,453,"Phillip Danault",40,HS,"gm",0,a)
        for i,(l,p,q) in enumerate(CMP):
            y=570+i*122;o=a*e(t,1.2+i*.35,.4);g.text(110,y-30,l,34,BM,"text2",0,o);g.line(110,y+8,970,y+8,"line",6,o);m=e(t,1.5+i*.35,.8);x1,x2=X(lerp(50,p,m)),X(lerp(50,q,m));g.line(x1,y+8,x2,y+8,"zone",10,o);g.circ(x2,y+8,17,"white",o);g.circ(x2,y+8,17,"mid",o,6);g.circ(x1,y+8,19,"ink",o)
        g.text(110,1150,"fewest",30,B,"grey",0,a);g.text(970,1150,"most",30,B,"grey",1,a)
    g.head(t,7,10.6,"Put every forward on one map.","The closer two dots are, the more alike they play.",7.6)
    g.head(t,10.6,20.8,"Similar players form groups. Those are the roles.")
    a=win(t,7.2,20.8)
    if a>0:
        px=lambda x:540+x*98;py=lambda y:770-y*88;k=(t-10.9)/1.6;i=int(k) if k>=0 else -1;last=i>=6
        for j,(n,ro,x,y) in enumerate(PT):
            q=e(t,7.5+j*.004,.5);X,Y=lerp(540,px(x),q),lerp(770,py(y),q);on=0<=i<6 and ro==F[i][0]
            if on: h=e(k-i,0,.2);g.circ(X,Y,8+5*h,"ink",a)
            else: g.circ(X,Y,8,"zone",a*q)
        if 0<=i<6:
            n,d,p=F[i];f=k-i;o=a*(e(f,0,.15) if i==0 or True else 1);x,y=next((x,y) for m,_,x,y in PT if m==p)
            g.circ(px(x),py(y),22,"ink",o,4);w=g.wid(p,HS,34);lx=min(max(px(x)-w/2,64),1016-w);g.rect(lx-10,py(y)-70,w+20,42,"ice",o*.9,8);g.text(lx,py(y)-38,p,34,HS,"ink",0,o)
            g.text(64,1130,n,64,HB,"ink",0,o);g.text(64,1182,d,38,B,"text2",0,o)
        g.note("Forwards. 16 measures squeezed onto two axes, so the groups overlap.",a)
    g.head(t,20.8,26,"Defencemen get their own five.",)
    a=win(t,21,26)
    if a>0:
        for i,(n,d,p) in enumerate(DD):
            y=300+i*180;o=a*e(t,21.3+i*.45,.4);dx=(1-e(t,21.3+i*.45,.4))*40;g.rect(64+dx,y,952,156,"white",o,14);g.rect(64+dx,y,952,156,"line",o,14,stroke=3);g.text(96+dx,y+66,n,52,HB,"ink",0,o);g.text(96+dx,y+118,d,33,B,"text2",0,o);g.text(988+dx,y+62,p,34,HS,"gm",1,o)
        g.note("Best fits this season. About two in three keep the same role next season.",a)
    g.head(t,26,32.6,"A role says how he plays, not how good he is.","Each dot is a forward's Impact. There's plenty of overlap, even between jobs this different.",27)
    a=win(t,26.2,32.6)
    if a>0:
        X=lambda v:540+v*860;g.line(X(0),500,X(0),1080,"mid",3,a,[8,8])
        for i,ro in enumerate(("High-volume scorer","Defensive checker")):
            y=690+i*320;o=a*e(t,26.6+i*.7,.4);g.text(64,y-150,ro,46,HS,"ink",0,o);g.line(90,y+20,990,y+20,"zone",3,o);pl=[]
            for j,(v,se,w) in enumerate(sorted(IM[ro])):
                x=X(v);lv=0
                while any(abs(x-p)<20 and lv==q for p,q in pl): lv+=1
                pl.append((x,lv));c="blue" if v-1.645*se>0 else "red" if v+1.645*se<0 else "mid";q=e(t,27+i*.7+j*.012,.35);g.circ(x,y-lv*21-(1-q)*30,9.5,c,a*q)
        for v in(-.4,-.2,0,.2,.4): g.text(X(v),1124,f"{v:+.1f}".replace("-","−") if v else "average skater",29,B,"grey",.5,a)
        x=64
        for c,l in(("blue","clearly above"),("mid","can't tell"),("red","clearly below")): g.circ(x+10,1172,10,c,a);x+=34+g.text(x+30,1182,l,29,B,"grey",0,a)+30
        g.note("5-on-5 Impact this season, 90% ranges.",a)
    g.end(t,32.6,"Player roles","A best-fit label for how a skater is used and what he does. Not a rating.","greyareahockey.com/model/roles")
run(draw,37.6,"roles")
