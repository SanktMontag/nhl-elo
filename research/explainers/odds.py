from lib import *
import csv,random
s=next(r for r in csv.DictReader(open(V2/"simulation.csv")) if r["Abbrev"]=="BUF");print({k:s[k] for k in("GP","PTS","Proj PTS","PTS p10","PTS p90","Playoffs","ELO")})
H=[(int(r["PTS"]),float(r["share"])) for r in csv.DictReader(open(V2/"simulation_points.csv")) if r["franchise"]==s["franchise"]];print(H[0],H[-1],sum(x for _,x in H))
gp,p0,po=int(float(s["GP"])),int(float(s["PTS"])),float(s["Playoffs"]);lo,hi=int(float(s["PTS p10"])),int(float(s["PTS p90"]))
rd=random.Random(5);PA=[]
for _ in range(140):
    f=rd.choices([h[0] for h in H],[h[1] for h in H])[0];n=82-gp;add=f-p0;st=[0]*n;order=[]
    for k in range(add): order.append(k)
    c=[0]*n
    while add>0:
        i=rd.randrange(n)
        if c[i]<2: c[i]+=1;add-=1
    y=[p0]
    for v in c: y.append(y[-1]+v)
    PA.append(y)
check(.63<=po<=.71,"Buffalo around 2 in 3")
def draw(g,t):
    g.base("Where season odds come from")
    X=lambda i:130+i/82*790;Y=lambda v:1090-v*5.2
    g.head(t,0,6,f"Buffalo has {p0} points. Will they make it?",f"{gp} games played, {82-gp} to go. Nobody knows, so we play them all out.",1)
    g.head(t,6,11.4,"Play the rest of the season once.","Each game is a weighted coin flip, using both teams' ratings, lineups and home ice.",6.8)
    g.head(t,11.4,17,"Then do it 10,000 times.","Same team, same schedule, different luck.",12.2)
    a=win(t,.3,17)
    if a>0:
        g.line(130,Y(0),920,Y(0),"mid",3,a)
        for v in(25,50,75,100,125): g.line(130,Y(v),920,Y(v),"line",2,a);g.text(114,Y(v)+10,str(v),30,B,"grey",1,a)
        g.text(130,Y(0)+44,"game 1",30,B,"grey",0,a);g.text(X(gp),Y(0)+44,"today",30,BM,"ink",.5,a);g.text(920,Y(0)+44,"82",30,B,"grey",1,a)
        q=g.c;q.set_line_join(K.LINE_JOIN_ROUND)
        if t>11.6:
            for j,y in enumerate(PA[1:]):
                p=cl((t-11.8-j*.022)/1.0)*(82-gp)
                if p<=0: continue
                m=int(p);q.new_path();q.move_to(X(gp),Y(p0));[q.line_to(X(gp+i),Y(y[i])) for i in range(1,m+1)];g.col("mid",a*.35);q.set_line_width(3);q.stroke()
        p=e(t,1.2,1.4);g.line(X(0),Y(0),X(gp*p),Y(p0*p),"ink",9,a);g.circ(X(gp*p),Y(p0*p),13,"ink",a)
        g.text(X(gp)-20,Y(p0)-34,f"{p0} points",44,HS,"ink",1,a*e(t,2.6,.4))
        if t>6.8:
            y=PA[0];p=cl((t-7)/2.6)*(82-gp);m=int(p);q.new_path();q.move_to(X(gp),Y(p0));[q.line_to(X(gp+i),Y(y[i])) for i in range(1,m+1)];g.col("ink",a);q.set_line_width(6);q.stroke();g.circ(X(gp+m),Y(y[m]),12,"ink",a)
            o=a*e(t,9.7,.4)*(1-e(t,11.4,.4));g.text(1016,Y(y[-1])-26,f"{y[-1]}",70,HB,"ink",1,o)
        g.note("The line to today is simplified. Runs drawn from our simulation's results." if t>11.4 else "The line to today is simplified.",a)
    g.head(t,17,22.6,"Count where they finish.",f"8 in 10 runs end with {lo} to {hi} points.",17.8)
    a=win(t,17.2,22.6)
    if a>0:
        X2=lambda v:110+(v-70)/(125-70)*860;mx=max(x for _,x in H);y=1020;g.line(110,y,970,y,"mid",3,a)
        for j,(v,x) in enumerate(H):
            if 70<=v<=125: g.rect(X2(v)-6.5,y-x/mx*500*e(t,17.6+(v-70)*.02,.6),13,x/mx*500*e(t,17.6+(v-70)*.02,.6),"ink" if lo<=v<=hi else "zone",a)
        for v in(80,90,100,110,120): g.text(X2(v),y+48,str(v),34,B,"grey",.5,a)
        g.text(540,y+104,"final points",36,BM,"grey",.5,a);g.note(f"Buffalo, 10,000 simulated seasons, through {DAY}.",a)
    g.head(t,22.6,28.4,f"They make the playoffs in {po*10000:,.0f} of them.",f"So we show {po*100:.0f}%. Still a real chance they miss.",23.4)
    a=win(t,22.8,28.4)
    if a>0:
        n=round(po*100)
        for j in range(100):
            o=a*e(t,23+j*.012,.3);cx=112+(j%10)*56;cy=470+(j//10)*56;g.circ(cx,cy,20,"ink" if j<n else "zone",o)
        o=a*e(t,24.6,.5);g.text(1016,800,f"{n*e(t,24.4,.8):.0f}%",176,HB,"ink",1,o);g.text(1016,860,"make the playoffs",38,BM,"text2",1,o);g.note(f"Each dot is 100 seasons. Through {DAY}.",a)
    g.end(t,28.4,"Season odds",f"The share of 10,000 simulated seasons where it happens. A {po*100:.0f}% chance still misses 1 time in 3.","greyareahockey.com/outlook")
run(draw,33.6,"odds")
