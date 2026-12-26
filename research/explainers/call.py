from lib import *
import csv,random
S={"PHI":[],"WPG":[]}
for r in csv.DictReader(open(SHOTS/"2026020492.csv")):
    if r["result"] in "SMG": S[r["team"]].append((float(r["x"]),float(r["y"]),float(r["xg_flurry"])))
def pois(sh):
    d=[1.]
    for *_,q in sh:
        n=[0.]*(len(d)+1)
        for k,p in enumerate(d): n[k]+=p*(1-q);n[k+1]+=p*q
        d=n
    return d
a_,b_=pois(S["PHI"]),pois(S["WPG"]);sh=sum(p*q*(1 if i>j else .5 if i==j else 0) for i,p in enumerate(a_) for j,q in enumerate(b_));print("PHI share",sh)
rd=random.Random(11);sim=lambda:(sum(rd.random()<q for *_,q in S["PHI"]),sum(rd.random()<q for *_,q in S["WPG"]))
R=[]
while len(R)<100: R.append(sim())
ph=sum(1 for x,y in R if x>y)+sum(.5 for x,y in R if x==y);print("in 100:",ph)
V={"c":0,"a":0,"m":0}
WIN={}
for r in csv.DictReader(open(V2/"games.csv")): WIN[r["game_id"]]="1" if int(float(r["Home Score"]))>int(float(r["Away Score"])) else "0"
for r in csv.DictReader(open(PLAYERS/f"team_xg_{SEASON}.csv")):
    if WIN.get(r["game_id"])==r["home"] and r["replay"]: q=float(r["replay"]);V["c" if q>=.75 else "a" if q<=.25 else "m"]+=1
N=sum(V.values());print(V,N)
def score(g,x,y,z,p,w,a): g.text(x-z*.25,y,str(p),z,HB,"ink",1,a);g.text(x,y-z*.04,"–",z*.8,HB,"zone",.5,a);g.text(x+z*.25,y,str(w),z,HB,"ink",0,a)
EX=example_game();XP=float(EX['phi'])/(float(EX['phi'])+float(EX['wpg']))
check(abs(sh-EX['share'])<.02,'the replays here match the site')
def draw(g,t):
    g.base("Calling a game")
    g.head(t,0,5.4,"The Jets won, 4–3. Did the better team win?","Flyers at Jets, December 8. Here's how we decide.",1.2)
    a=win(t,.3,5.4)
    if a>0:
        g.text(300,560,"Flyers",56,HS,"ink",.5,a);g.text(780,560,"Jets",56,HS,"ink",.5,a)
        g.text(300,790,"3",260,HB,"ink",.5,a*e(t,.7));g.text(780,790,"4",260,HB,"ink",.5,a*e(t,1))
        o=a*e(t,2.4);g.text(300,930,EX["phi"],100,HB,"grey",.5,o);g.text(780,930,EX["wpg"],100,HB,"grey",.5,o);g.text(540,922,"expected goals",36,BM,"grey",.5,o)
        g.rect(110,985,860*XP*e(t,2.8,.9)-3,56,"ink",o,8);g.rect(110+860*XP+3,985,(860*(1-XP)-3)*e(t,3.4,.5),56,"zone",o,8)
    g.head(t,5.4,13.4,"Play it again with the same shots.","Every shot gets its own roll of the dice. A 0.15 xG shot goes in 15 times in 100.",6.2)
    a=win(t,5.6,13.4)
    if a>0:
        i=min(2,int(max(0,(t-7)/2.0)));u=(t-7-2*i)/1.2;P=random.Random(50+i);tot=[0,0];pr=cl(u)
        rr=(R[0],R[1],R[2])[i]
        for k,c in enumerate(("PHI","WPG")):
            ox=64+k*486;m=g.rink(ox,500,5.48,a);sh_=S[c];hit=set(random.Random(70+i*2+k).choices(range(len(sh_)),weights=[q for *_,q in sh_],k=60)[:0]);order=sorted(range(len(sh_)),key=lambda j:-sh_[j][2]*random.Random(i*999+j*7+k).random());hit=set(order[:rr[k]])
            for j,(x,y,q) in enumerate(sh_):
                if x<25:continue
                X,Y=m(x,y);Rr=(1.1+math.sqrt(q)*4.6)*5.48;on=j/len(sh_)<pr and t>7
                if j in hit and on: g.circ(X,Y,Rr,"ink",a);g.circ(X,Y,Rr,"white",a,2.5);tot[k]+=1
                else: g.circ(X,Y,Rr,"white",a*.6);g.circ(X,Y,Rr,"mid" if on else "zone",a,2.5)
            g.text(ox,482,("Flyers","Jets")[k],40,HS,"ink",0,a);g.text(ox+466,1030,str(rr[k] if u>=1 else tot[k]) if t>7 else "0",110,HB,"ink",1,a)
        g.text(64,1022,f"Replay {i+1}" if t>7 else "Replay",46,HS,"grey",0,a)
        for j in range(3):
            if t>7+2*j+1.3: x,y=R[j];g.text(64+j*316,1130,f"{x}–{y} "+("Flyers" if x>y else "Jets" if y>x else "tied"),40,HS,"text2",0,a)
        g.note("Simulated replays of the same shots.",a)
    g.head(t,13.4,20.4,"Now do it thousands of times.","The Flyers win 9 replays in 10. On these chances, the Jets usually lose.",15.8)
    a=win(t,13.6,20.4)
    if a>0:
        for j,(x,y) in enumerate(R):
            o=a*e(t,14+j*.017,.2);cx=110+(j%10)*88;cy=440+(j//10)*49;ph_=x>y;w=x==y;g.rect(cx,cy,80,42,"ink" if ph_ else "zone" if w else "white",o,6)
            if y>x: g.rect(cx,cy,80,42,"mid",o,6,stroke=3)
            g.text(cx+40,cy+31,f"{x}–{y}",29,HS,"white" if ph_ else "ink",.5,o)
        o=a*e(t,16,.5);p=e(t,16,1);g.rect(110,972,860*sh*p-3,70,"ink",o,8);g.rect(110+860*sh+3,972,860*(1-sh)-3,70,"white",o*p,8);g.rect(110+860*sh+3,972,860*(1-sh)-3,70,"mid",o*p,8,stroke=3)
        g.text(110,1118,f"Flyers {sh*100*p:.0f}%",66,HB,"ink",0,o);g.text(970,1118,f"Jets {100-round(sh*100)}%",66,HB,"grey",1,o)
        g.text(110,1168,"Shaded = tied after regulation, split between them.",28,B,"grey",0,o);g.note("100 replays shown.",a)
    g.head(t,20.4,28.4,"Then we make the call.","It takes 3 replays in 4 to say one side was better. Anything less is Close.",21.2)
    a=win(t,20.6,28.4)
    if a>0:
        X=lambda v:110+v*860;y=640
        for i,(l,u,c,nm,s1) in enumerate(((0,.25,"zone","Against","the play"),(.25,.75,"line","Close",""),(.75,1,"zone","Carried","play"))):
            o=a*e(t,21+i*.4,.4);g.rect(X(l)+3,y,X(u)-X(l)-6,110,c,o,8);g.text((X(l)+X(u))/2,y+(50 if s1 else 68),nm,40,HS,"ink",.5,o);s1 and g.text((X(l)+X(u))/2,y+90,s1,40,HS,"ink",.5,o)
        for v,l in((0,"0"),(.25,"1 in 4"),(.75,"3 in 4"),(1,"all")): g.text(X(v),y+158,l,31,B,"grey",0 if v==0 else 1 if v==1 else .5,a)
        g.text(540,y-44,"How many replays does the winner win?",38,BM,"text2",.5,a*e(t,21))
        o=a*e(t,23.2,.4);x=X(lerp(.5,1-sh,e(t,23.4,1)));q=g.c;q.new_path();q.move_to(x,y+116);q.line_to(x-24,y+176);q.line_to(x+24,y+176);q.close_path();g.col("ink",o);q.fill();g.rect(x-46,y+176,150,62,"ink",o,10);g.text(x+29,y+221,"Jets",42,HS,"white",.5,o)
        o=a*e(t,24.8,.5);g.text(110,1010,"Jets win, against the play.",68,HB,"ink",0,o)
        o=a*e(t,26,.5);g.text(110,1090,f"It's rare: {V['a']} of {N} games this season.",40,BM,"text2",0,o);g.text(110,1142,f"Most ({V['m']*100/N:.0f}%) are Close.",40,BM,"text2",0,o)
        g.note(f"Through {DAY}.",o)
    g.end(t,28.4,"The call","Replay the chances. If one side wins 3 in 4 or more, we say so. If not, it was close.","greyareahockey.com/games")
run(draw,33.6,"call")
