from lib import *
import csv,random
A={}
for r in csv.DictReader(open(PLAYERS/f"team_xg_{SEASON}.csv")):
    z=A.setdefault(r["team"],[0,0]);z[0]+=float(r["xgf_5v5"]);z[1]+=float(r["xga_5v5"])
T=sorted((100*a/(a+b),k) for k,(a,b) in A.items());print(T[0],T[-1],len(T))
random.seed(7)
# example shots: 30 xG-tenths for, 20 against
F=[.4,.1,.3,.2,.5,.1,.3,.4,.2,.5];O=[.3,.2,.4,.1,.3,.2,.5]
ev=sorted([(random.random()*5.2+1.4,1,v,random.uniform(-150,150),random.uniform(60,260)) for v in F]+[(random.random()*5.2+1.4,0,v,random.uniform(-150,150),random.uniform(60,260)) for v in O])
def bar(g,y,f,ag,a,lab=True,h=110):
    tot=f+ag
    if tot<=0:return
    p=f/tot;x=110+860*(1-p);g.rect(110,y,860*(1-p)-3,h,"zone",a,8);g.rect(x+3,y,860*p-3,h,"ink",a,8)
def draw(g,t):
    g.base("What is xGF%?")
    g.head(t,0,8,"Chances go both ways. Who's getting more?","Every shot counts for what it was worth. Bigger circles are better chances.",.9)
    a=win(t,.3,8)
    if a>0:
        g.al=a;cx,cy=540,660;g.rect(110,470,860,380,"white",1,100);g.rect(110,470,860,380,"mid",1,100,stroke=4);g.line(540,472,540,848,"zone",5);g.circ(540,660,62,"zone",1,4)
        for s_ in(-1,1): g.line(540+s_*365,495,540+s_*365,825,"zone",3);g.rect(540+s_*365-(18 if s_<0 else 0),634,18,52,"mid",1,0,4)
        f=ag=0
        for t0,us,v,dy,dx in ev:
            q=cl((t-t0)/.45)
            if q<=0:continue
            if us:f+=v
            else: ag+=v
            sd=1 if us else -1;x=540+sd*(365-dx*.9);y=660+dy;R=14+v*44
            if us: g.circ(x,y,R*(1.6-.6*q),"ink",q);g.circ(x,y,R*(1.6-.6*q),"white",q,2.5)
            else: g.circ(x,y,R*(1.6-.6*q),"white",q);g.circ(x,y,R*(1.6-.6*q),"mid",q,4)
        g.text(110,945,"Against",38,BM,"grey");g.text(970,945,"For",38,HS,"ink",1)
        g.text(110,1040,f"{ag:.1f}",92,HB,"grey");g.text(970,1040,f"{f:.1f}",92,HB,"ink",1);bar(g,1070,f,ag,1,h=70);g.al=1
        g.note("Example numbers, in expected goals.",a)
    g.head(t,8,15,"xGF% is your share of the chances.","Expected goals for, divided by all of them. 5-on-5 only, so power plays don't tilt it.",8.8)
    a=win(t,8.2,15)
    if a>0:
        o=a*e(t,8.8,.5);g.text(270,600,"3.0",120,HB,"ink",.5,o);g.text(270,652,"for",36,B,"grey",.5,o);g.line(130,690,410,690,"ink",6,a*e(t,9.6,.4));o=a*e(t,9.8,.5);g.text(270,800,"3.0 + 2.0",92,HB,"ink",.5,o);g.text(270,852,"for + against",36,B,"grey",.5,o)
        o=a*e(t,10.8,.5);g.text(500,722,"=",100,HB,"grey",.5,o);g.text(790,745,f"{60*e(t,10.9,.8):.0f}%",190,HB,"ink",.5,o)
        bar(g,960,lerp(1,3,e(t,11,.8)),lerp(1,2,e(t,11,.8)),a*e(t,10.8,.4));g.line(540,935,540,1095,"red",0.01,0);o=a*e(t,12,.4);g.line(540,925,540,1105,"mid",4,o,[9,8]);g.text(540,1145,"50%: chances shared equally",33,B,"grey",.5,o);g.note("Example numbers.",a)
    g.head(t,15,22.4,"A few points is a big deal.","Every team's share this season. Most sit within five points of 50%.",16)
    a=win(t,15.2,22.4)
    if a>0:
        X=lambda v:110+(v-38)/(62-38)*860;y=930;g.line(110,y+70,970,y+70,"zone",3,a)
        for v in(40,45,50,55,60): g.line(X(v),y+62,X(v),y+78,"zone",3,a);g.text(X(v),y+122,f"{v}%",31,B,"grey",.5,a)
        g.line(X(50),600,X(50),y+70,"mid",3,a,[8,8]);pl=[]
        for i,(v,k) in enumerate(T):
            x=X(v);lv=0
            while any(abs(x-px)<37 and lv==pv for px,pv in pl): lv+=1
            pl.append((x,lv));o=e(t,15.7+i*.05,.5);yy=y+36-lv*40-(1-o)*160;ex=i in(0,31);g.circ(x,yy,17,"ink" if ex else "mid",a*o)
            if ex: q=a*e(t,18+(i>0)*.6,.5);an=0 if i==0 else 1;xx=x+(-17 if i==0 else 17);nm=TEAM[k].rsplit(" ",1)[0];g.text(xx,yy-88,nm,38,HS,"ink",an,q);g.text(xx,yy-36,f"{v:.0f}%",56,HB,"ink",an,q)
        g.note(f"5-on-5, through {DAY}.",a)
    g.head(t,22.4,28,"For a player, it's a team effort.","It counts every chance while he's on the ice, so his linemates and opponents are in it too.",23.2)
    a=win(t,22.6,28)
    if a>0:
        for i in range(5):
            o=a*e(t,23+i*.12,.4);x=190+i*175;g.circ(x,620,58 if i==2 else 50,"ink" if i==2 else "zone",o)
            if i==2: g.circ(x,620,74,"ink",o,5)
        g.text(540,755,"One number for all five",42,HS,"ink",.5,a*e(t,24,.4));bar(g,810,3,2,a*e(t,24.2,.5));g.text(940,882,"60%",56,HB,"white",1,a*e(t,24.5,.4))
        g.text(540,1010,"Next: Rel xGF%, which compares him",38,BM,"text2",.5,a*e(t,25.2,.5));g.text(540,1058,"with his own team.",38,BM,"text2",.5,a*e(t,25.2,.5))
    g.end(t,28,"xGF%","The share of expected goals that went your way at 5-on-5. Above 50% means you had more of the chances.","greyareahockey.com/skaters")
run(draw,33,"xgf")
