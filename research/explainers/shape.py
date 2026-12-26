from lib import *
import json
D=json.load(open(BUILD/"data.json"));xs=D["xs"];Lg=D["league"];A=[("Minnesota","MIN"),("New Jersey","NJD")];X=lambda v:90+(max(-.5,min(.6,v))+.5)/1.1*900
check(abs(D['teams']['MIN']['v']['v']-D['teams']['NJD']['v']['v'])<.05 and all(.18<D['teams'][k]['v']['v']<.32 for k in('MIN','NJD')) and D['teams']['NJD']['sd']>1.2*D['teams']['MIN']['sd'],'Minnesota and New Jersey: same total, about a quarter goal, different spread')
for _,k in A: print(k,D["teams"][k]["v"],D["teams"][k]["ps"][:3])
def shape(g,d,y,s,c,a,stroke=0):
    q=g.c;q.new_path();q.move_to(X(xs[0]),y)
    for x,v in zip(xs,d): q.line_to(X(x),y-v*s)
    q.line_to(X(xs[-1]),y)
    if stroke: g.col(c,a);q.set_line_width(stroke);q.set_dash([10,8]);q.stroke();q.set_dash([])
    else: q.close_path();g.col(c,a);q.fill()
def dots(g,k,y,t,t0,a):
    pl=[]
    for j,(n,gr,v,se,w) in enumerate(sorted(D["teams"][k]["ps"],key=lambda p:p[2])):
        x=X(v);lv=0;R=8+w/760*8
        while any(abs(x-p)<27 and lv==q for p,q in pl): lv+=1
        pl.append((x,lv));c="blue" if v-1.645*se>0 else "red" if v+1.645*se<0 else "mid";o=a*e(t,t0+j*.07,.35);yy=y+30+lv*28;g.circ(x,yy,R,c,o)
def ax(g,y,a):
    for v in(-.4,-.2,0,.2,.4): g.text(X(v),y,f"{v:+.1f}".replace("-","−") if v else "average skater",28,B,"grey",.5,a)
def draw(g,t):
    g.base("What is team shape?")
    g.head(t,0,8,"Line up every skater by his Impact.","Minnesota's regulars. Weaker on the left, stronger on the right. Bigger dots play more.",.8)
    a=win(t,.3,8)
    if a>0:
        y=850;g.line(90,y,990,y,"zone",3,a);g.line(X(0),600,X(0),y+140,"mid",3,a,[8,8]);dots(g,"MIN",y,t,1.2,a);o=e(t,4,.9);shape(g,[v*o for v in D["teams"]["MIN"]["d"]],y,74,"zone",a);ax(g,1070,a)
        g.text(110,500,"Pile them up",42,HS,"ink",0,a*e(t,4.4));g.text(110,548,"and the team has a shape.",42,HS,"ink",0,a*e(t,4.4))
        g.circ(106,1130,11,"blue",a);g.text(126,1140,"clearly above average",29,B,"grey",0,a);g.circ(426,1130,11,"mid",a);g.text(446,1140,"can't tell",29,B,"grey",0,a);g.circ(600,1130,11,"red",a);g.text(620,1140,"clearly below",29,B,"grey",0,a)
        g.note(f"5-on-5 Impact, expected goals per hour. Through {DAY}.",a)
    g.head(t,8,17.6,"About the same total. Different build.","Per game, both rate about a quarter of a goal better than an average team.",8.8)
    a=win(t,8.2,17.6)
    if a>0:
        for i,(n,k) in enumerate(A):
            y=670+i*335;t0=8.8+i*1.2;o=a*e(t,t0,.5);g.line(90,y,990,y,"zone",3,o);g.line(X(0),y-190,X(0),y+110,"mid",3,o,[8,8]);shape(g,[v*e(t,t0+.2,.8) for v in D["teams"][k]["d"]],y,55,"zone",o);dots(g,k,y,t,t0+.4,a)
            v=D["teams"][k]["v"]["v"];g.text(90,y-150,n,46,HS,"ink",0,o);g.text(990,y-140,f"{v:+.2f}",70,HB,"ink",1,a*e(t,t0+1,.4))
            p=D["teams"][k]["ps"][0];o=a*e(t,12.6+i*.9,.5);g.text(X(p[2])+26,y+42,p[0],36,HS,"ink",0,o)
        ax(g,1184,a);g.note("Expected goals per game at 5-on-5, against an average team.",a*e(t,9.4))
    g.head(t,17.6,24.6,"One is packed together. One has more stars.","Minnesota leans on depth. New Jersey stretches further both ways.",18.4)
    a=win(t,17.8,24.6)
    if a>0:
        y=960;g.line(90,y,990,y,"zone",3,a);g.line(X(0),520,X(0),y,"mid",3,a,[8,8]);shape(g,[v*e(t,18.2,.8) for v in D["teams"]["MIN"]["d"]],y,100,"zone",a);o=a*e(t,19.4,.6)
        q=g.c;d=D["teams"]["NJD"]["d"];q.new_path();q.move_to(X(xs[0]),y);[q.line_to(X(x),y-v*100) for x,v in zip(xs,d)];g.col("ink",o);q.set_line_width(7);q.stroke()
        ax(g,1010,a);g.rect(110,1080,40,30,"zone",a,4);g.text(164,1106,"Minnesota",36,BM,"ink",0,a);g.line(420,1096,466,1096,"ink",7,o);g.text(480,1106,"New Jersey",36,BM,"ink",0,o)
        g.note("How a team is built, not a prediction. We found no sign that one build wins more.",a*e(t,20.6))
    g.end(t,24.6,"Team shape","Where a team's ice time goes, from its weakest regulars to its strongest.","greyareahockey.com/teams")
run(draw,29.8,"shape")
