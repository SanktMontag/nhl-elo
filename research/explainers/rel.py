from lib import *
def onoff(n):
    on,r=100*float(SKATERS[n]["oi_xgf_pct_5v5"]),100*float(SKATERS[n]["rel_xgf_pct_5v5"]);return on,on-r
P=[("Zach Werenski","Columbus",*onoff("Zach Werenski")),("Rasmus Andersson","Vegas",*onoff("Rasmus Andersson"))];SAME=f"{P[0][2]:.0f}%"
check(round(P[0][2])==round(P[1][2]) and P[0][2]-P[0][3]>2 and P[1][2]-P[1][3]<-2,"Werenski and Andersson at the same share, one up on his team and one down")
def draw(g,t):
    g.base("What is Rel xGF%?")
    g.head(t,0,6,f"Two defencemen. Both at {SAME} of the chances.","Same number. Are they having the same season?",2)
    g.head(t,6,14.5,"Now look at their teams without them.","One team does better when he's on the ice. The other does worse.",9.6)
    a=win(t,.3,14.5)
    if a>0:
        up=e(t,6.1,.8)
        for i,(n,tm,on,off) in enumerate(P):
            y=lerp(600,520,up)+i*lerp(260,330,up);o=a*e(t,.7+i*.6,.5);w=g.wid(n,HS,50);g.text(110,y,n,50,HS,"ink",0,o);g.text(128+w,y,tm,36,B,"grey",0,o)
            k=lambda v:(v-35)/25*700
            L=lambda v:v/100*1300
            g.rect(110,y+30,L(on)*e(t,1+i*.6,.9),84,"ink",o,8);g.text(134,y+88,"on the ice",38,BM,"white",0,o*e(t,1.5+i*.6));g.text(110+L(on)-22,y+93,f"{on:.0f}%",58,HB,"white",1,o*e(t,1.6+i*.6))
            q=a*e(t,6.9+i*1.1,.5);g.rect(110,y+126,L(off)*e(t,6.9+i*1.1,.9),84,"zone",q,8);g.text(134,y+184,"on the bench",38,BM,"ink",0,q);g.text(110+L(off)-22,y+189,f"{off:.0f}%",58,HB,"ink",1,q)
        g.note(f"His team's share of 5-on-5 expected goals, through {DAY}.",a)
    g.head(t,14.5,21.5,"The gap is Rel xGF%.","His team's share with him on the ice, minus its share with him on the bench.",15.2)
    a=win(t,14.7,21.5)
    if a>0:
        X=lambda v:110+(v-42)/16*860
        for i,(n,tm,on,off) in enumerate(P):
            y=640+i*290;o=a*e(t,15.2+i*1.7,.5);g.text(110,y-92,n,46,HS,"ink",0,o);d=on-off;g.text(970,y-84,f"{d:+.0f} points".replace("-","−"),66,HB,"ink",1,a*e(t,16.5+i*1.7,.5))
            g.line(110,y,970,y,"line",5,o);g.circ(X(off),y,22,"white",o);g.circ(X(off),y,22,"mid",o,6);x=lerp(X(off),X(on),e(t,15.8+i*1.7,.9));s_=1 if on>off else -1
            g.line(X(off)+s_*25,y,x,y,"ink",10,o if abs(x-X(off))>30 else 0);g.circ(x,y,24,"ink",a*e(t,15.8+i*1.7,.3))
            g.text(X(off),y+66,f"bench {off:.0f}%",34,B,"grey",.5,o);g.text(X(on),y+66,f"ice {on:.0f}%",34,BM,"ink",.5,a*e(t,16.5+i*1.7,.4))
        g.note(f"5-on-5, through {DAY}. Part of a gap like this can still be luck.",a)
    g.head(t,21.5,28,"It still isn't all him.","Play every shift beside a star and your Rel goes up too. Impact is the one that adjusts for that.",22.4)
    a=win(t,21.7,28)
    if a>0:
        for i,(n,d,c) in enumerate((("xGF%","The team's share with him on",0),("Rel xGF%","Compared with his team without him",0),("Impact","Adjusted for linemates and opponents",1))):
            y=490+i*215;o=a*e(t,22.6+i*1.0,.5);dy=(1-e(t,22.6+i*1.0,.5))*24;g.rect(110,y+dy,860,180,"ink" if c else "white",o,16)
            if not c: g.rect(110,y+dy,860,180,"line",o,16,stroke=3)
            g.text(146,y+78+dy,n,58,HB,"white" if c else "ink",0,o);g.text(146,y+136+dy,d,38,B,"white" if c else "text2",0,o)
    g.end(t,28,"Rel xGF%","How a team's share of the 5-on-5 chances changes when he's on the ice instead of the bench.","greyareahockey.com/skaters")
run(draw,33,"rel")
