from lib import *
import json,csv
D=json.load(open(BUILD/"data.json"))["bd"]["PHI"];sk=D["forwards"]+D["defence"];M=D["forwards"][0];gk=D["goalies"][0]
O=[]
for r in csv.DictReader(open(PLAYERS/f"games_{SEASON}_PHI.csv")):
    if r["name"]==M["name"] and int(r["game_id"])!=2026020492 and float(r["toi_5v5"] or 0)>=3 and r["has_shifts"]=="1": O.append(float(r["oi_xgf_5v5"])-float(r["oi_xga_5v5"]))
print(M,len(O),sum(1 for v in O if M["lo"]<=v<=M["hi"]));sh=lambda n:n.split()[0][0]+". "+" ".join(n.split()[1:])
sg=lambda v:f"{v:+.1f}".replace("-","−") if abs(v)>=.05 else "0.0"
def bar(g,X,y,s,a,h,gr=1):
    c="blue" if s["call"]=="above" else "red" if s["call"]=="below" else "gm"
    g.rect(X(s["lo"]),y-h/2,X(s["hi"])-X(s["lo"]),h,"zone",a*.75,h*.2);v=max(-1.5,min(1.5,s["net"]))*gr;x0,x1=sorted((X(0),X(v)));g.rect(x0,y-h*.24,max(x1-x0,2),h*.48,c,a)
    if s["net"]>1.5 and gr>=1:
        q=g.c;q.new_path();q.move_to(X(1.5),y-h*.45);q.line_to(X(1.5)+h*.55,y);q.line_to(X(1.5),y+h*.45);q.close_path();g.col(c,a);q.fill()
    return c
def draw(g,t):
    g.base("The player breakdown")
    X=lambda v:540+v/1.6*430
    g.head(t,0,6,"Matvei Michkov had a big night. Big for him?","Flyers at Jets, December 8. At 5-on-5, his team had the better of the chances with him on.",1)
    a=win(t,.3,6)
    if a>0:
        for i,(l,v,c) in enumerate((("Flyers chances",1,"ink"),("Jets chances",0,"zone"))): pass
        r=next(r for r in csv.DictReader(open(PLAYERS/f"games_{SEASON}_PHI.csv")) if r["name"]==M["name"] and r["game_id"]=="2026020492");f,ag=float(r["oi_xgf_5v5"]),float(r["oi_xga_5v5"]);k=860/max(f,ag)*.8
        for i,(l,v,c) in enumerate((("For",f,"ink"),("Against",ag,"zone"))):
            y=560+i*190;o=a*e(t,1.2+i*.6,.4);g.text(110,y-22,l,40,BM,"text2",0,o);g.rect(110,y,k*v*e(t,1.3+i*.6,.9),84,c,o,8);g.text(110+k*v+20,y+62,f"{v:.1f}",60,HB,"ink",0,a*e(t,2+i*.6,.4))
        o=a*e(t,3.6,.5);g.text(110,1060,sg(M["net"]),170,HB,"ink",0,o);g.text(430,1005,"expected goals,",44,HS,"text2",0,o);g.text(430,1058,"for minus against",44,HS,"text2",0,o);g.note(f"On the ice for {int(M['toi5'])} minutes at 5-on-5.",a*e(t,3.6))
    g.head(t,6,13.2,"First, what's normal for him?",f"Each dot is one of his other games. 9 in 10 of his ordinary nights should land in the band.",6.8)
    a=win(t,6.2,20.2)
    if a>0:
        y=800;up=e(t,13.3,.6);o=a*e(t,9.6,.7);g.rect(X(M["lo"]),y-150,X(M["hi"])-X(M["lo"]),200,"zone",o*.6,12)
        g.line(110,y+90,970,y+90,"zone",3,a)
        for v in(-1.5,-1,-.5,0,.5,1,1.5): g.line(X(v),y+82,X(v),y+98,"zone",3,a);g.text(X(v),y+138,sg(v) if v else "0",30,B,"grey",.5,a)
        g.text(110,y+190,"worse",32,B,"grey",0,a);g.text(970,y+190,"better",32,B,"grey",1,a);pl=[]
        for j,v in enumerate(O):
            x=X(max(-1.58,min(1.58,v)));lv=0
            while any(abs(x-p)<23 and lv==q for p,q in pl): lv+=1
            pl.append((x,lv));q=e(t,7.2+j*.05,.3);g.circ(x,y+30-lv*24-(1-q)*40,10.5,"mid",a*q*(1-.45*up))
        o=a*e(t,10.4,.4);g.text((X(M["lo"])+X(M["hi"]))/2,y-172,"his usual range",38,HS,"text2",.5,o)
        o=a*up;xx=X(lerp(0,M["net"],e(t,13.6,1.1)));g.rect(X(0),y-60,xx-X(0),46,"blue" if t>14.4 else "gm",o);g.text(min(xx,900),y-225,sg(M["net"]),92,HB,"blue",.5,a*e(t,14.8,.4))
    g.head(t,13.2,20.2,"Then, where did this night land?","Past the band, so it gets colour. Inside it, the bar would stay grey.",15)
    if a>0: g.note("Scaled to the minutes he played that night.",a*e(t,10.4,.4))
    g.head(t,20.2,28.4,"Do that for everyone and you have the card.","Lots of blue on a night they lost.",22.6)
    a=win(t,20.4,28.4)
    if a>0:
        X2=lambda v:640+v/1.6*300;n=0
        for v in(-1.5,0,1.5): g.line(X2(v),400,X2(v),1092,"line" if v else "mid",2,a);g.text(X2(v),1122,sg(v) if v else "0",26,B,"grey",.5,a)
        for i,s in enumerate(sk):
            y=418+i*36.5+(16 if i>=len(D["forwards"]) else 0);o=a*e(t,20.7+i*.11,.35);c=bar(g,X2,y,s,o,27,e(t,20.9+i*.11,.5));g.text(64,y+10,sh(s["name"]),30,BM,"ink",0,o);g.text(1016,y+10,sg(s["net"]),30,HS,c if c!="gm" else "grey",1,o)
        o=a*e(t,24.4,.5);g.rect(64,1138,952,54,"white",o,8);g.rect(64,1138,952,54,"line",o,8,stroke=2);g.text(84,1175,f"In goal, {sh(gk['name'])}: 4 goals on {gk['xga']:.1f} expected. Within normal luck.",29,BM,"text2",0,o)
        g.note("Band: his usual range. Bar: that night, 5-on-5 xG for minus against.",a)
    g.end(t,28.4,"Breakdown","Was anyone out of the ordinary? Every player, measured against his own usual night.","greyareahockey.com/model/usual")
run(draw,33.6,"breakdown")
