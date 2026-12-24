from lib import *
import csv
S={"PHI":[],"WPG":[]}
for r in csv.DictReader(open(SHOTS/"2026020492.csv")):
    if r["result"] in "SMG" and r["state"]!="EN": S[r["team"]].append((float(r["x"]),float(r["y"]),float(r["xg"]),float(r["xg_flurry"]),r["result"]=="G",(int(r["period"])-1)*1200+int(r["t"])%1200))
P=[("From the point",34,12,2),("Faceoff circle",69,-22,7),("Right in front",83,3,15)]
import random
random.seed(4);HIT=[set(random.sample(range(100),n)) for *_,n in P]
def draw(g,t):
    g.base("What is xG?")
    g.head(t,0,5.2,"Not every shot is equal.","Three shots. Which one would you want?")
    a=win(t,.2,5.4)
    if a>0:
        g.al=a;m=g.rink(115,400,10);net=m(90.5,0)
        for i,(l,x,y,n) in enumerate(P):
            t0=1.2+i*1.15;p=m(x,y);q=e(t,t0,.4);f=cl((t-t0-.45)/.45);s=f*f
            if q>0:
                g.line(p[0],p[1],lerp(p[0],net[0]+(i-1)*14,s),lerp(p[1],net[1],s),"mid",4,.8,[10,9])
                g.circ(*p,20*q,"ink",1,4)
                if 0<f<1: g.circ(lerp(p[0],net[0],s),lerp(p[1],net[1],s),13)
                g.text(*((p[0],p[1]+62,l,36,BS,"ink",.5,q) if i==1 else (p[0]+34,p[1]+12+(14 if i==2 else 0),l,36,BS,"ink",0,q)))
        g.al=1
    g.head(t,5.2,13.4,"xG is how often a shot like that goes in.","Each dot is one shot. The bright dots are goals." if SITE=="dark" else "Each dot is one shot. Dark dots are goals.")
    a=win(t,5.4,13.4)
    if a>0:
        for i,(l,x,y,n) in enumerate(P):
            ox=84+i*326;g.text(ox-10,520,l,37,BS,"ink",0,a);k=0
            for j in range(100):
                cx,cy=ox+(j%10)*27,570+(j//10)*27;o=e(t,5.6+j*.008+i*.15,.3);hit=j in HIT[i]
                if hit: k+=1
                h=e(t,7.4+i*.9+k*.05,.3) if hit else 0
                g.circ(cx,cy,9.5,"zone",a*o)
                if h: g.circ(cx,cy,9.5+3*h,"ink",a*h)
            o=a*e(t,7.6+i*.9,.5);g.text(ox-10,920,f"{n} in 100",44,HS,"text2",0,o);g.text(ox-10,1010,f"{n/100:.2f}",88,HB,"ink",0,o);g.text(ox+2+g.wid(f"{n/100:.2f}",HB,88),1010,"xG",44,HS,"grey",0,o)
        g.note("This season's averages, rounded. Shot type and the play before it count too.",a*e(t,10,.5))
    g.head(t,13.4,20.2,"Add up every shot and you get a team's night.","Flyers at Jets, December 8. Bigger circles are better chances.")
    g.head(t,20.2,25.4,"The Flyers had far better chances. The Jets won, 4–3.","One night can go like that. It's why we show both.")
    a=win(t,13.6,25.4)
    if a>0:
        g.al=a;pr=cl((t-14.6)/4.6)*3600
        for i,(c,nm) in enumerate((("PHI","Flyers"),("WPG","Jets"))):
            ox=64+i*486;m=g.rink(ox,520,5.48);tot=0;gl=0
            for x,y,r,fl,go,tt in S[c]:
                if tt<=pr:
                    tot+=fl;gl+=go;p=cl((pr-tt)/90)
                    if x<25: continue
                    R=(1.1+math.sqrt(r)*4.6)*5.48*(1.7-.7*p);X,Y=m(x,y)
                    if go: g.circ(X,Y,R,"ink",.95);g.circ(X,Y,R,"white",1,2.5)
                    else: g.circ(X,Y,R,"white",.6);g.circ(X,Y,R,"mid",1,2.5)
            g.text(ox,498,nm,44,HS)
            w=g.text(ox,1058,f"{tot:.1f}",92,HB);g.text(ox+w+10,1058,"xG",40,HS,"grey")
            o=e(t,19.6,.5);g.text(ox+262,1058,str(gl),92,HB,"ink",0,o);g.text(ox+272+g.wid(str(gl),HB,92),1058,"goals",40,HS,"grey",0,o)
        g.al=1;g.circ(76,1165,11,"ink",a);g.text(98,1175,"goal",29,B,"grey",0,a);g.circ(196,1165,11,"mid",a,2.5);g.text(218,1175,"saved or missed",29,B,"grey",0,a)
    g.end(t,25.4,"xG","Goals say what happened. Expected goals say what the chances were worth.","greyareahockey.com/model/xg")
run(draw,30.5,"xg")
