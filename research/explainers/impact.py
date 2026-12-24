from lib import *
import random
R=[([1,2,3,4],[1,2,3,4,5],.8),([1,5,3,6],[6,7,3,8,5],.35),([7,2,8,4],[1,9,3,4,8],.55),([7,9,8,6],[2,7,6,9,5],.3),([1,2,8,6],[1,2,9,4,8],.7),([5,9,3,4],[6,7,3,8,9],.2)]
IM=[(n,SKATERS[n]['team'],float(rating(n)['ev_net']),float(rating(n)['ev_net_se'])) for n in ('Adam Fox','Damon Severson')]
check(colour(IM[0][2],Z*IM[0][3])=='blue','Fox clearly above average')
check(colour(IM[1][2],Z*IM[1][3])=='grey','Severson not clear yet (the grey example should not be a star)')
sh=lambda n:["#8A949E","#A3ACB5","#6B7782","#B7BFC7","#7A858F","#99A3AC","#C1C8CF","#AEB6BE","#848F99"][n-1]
seg=[("Linemates",.25),("Opponents and shift starts",.10),("Score and home ice",.05)]
def draw(g,t):
    g.base("What is Impact?")
    g.head(t,0,6,"When he's on the ice, his team wins the chances.","But hockey is played five at a time. Is it him, or the company he keeps?",2.2)
    a=win(t,.3,6.2)
    if a>0:
        g.al=a;g.rect(110,520,860,430,"white",1,110);g.rect(110,520,860,430,"mid",1,110,stroke=4);g.line(540,522,540,948,"zone",5)
        g.circ(540,735,74,"zone",1,4)
        me=[(610,735),(700,610),(700,860),(840,665),(840,805)];op=[(470,735),(380,615),(385,855),(245,668),(240,802)]
        for i,(x,y) in enumerate(op): g.circ(x+7*math.sin(t*1.7+i),y+8*math.cos(t*1.3+i*2),29,"mid",1,6)
        for i,(x,y) in enumerate(me):
            x+=7*math.sin(t*1.5+i*2);y+=8*math.cos(t*1.6+i);g.circ(x,y,30,"ink" if i==0 else "zone")
            if i==0: g.circ(x,y,44,"ink",.9,5)
            elif t>2.2: g.circ(x,y,30+12*e(t,2.4+i*.15,.4),"mid",e(t,2.4+i*.15,.4),4)
        o=e(t,1,.7);g.text(110,1050,"His team's chances with him on",37,BM,"text2",0,o);g.rect(110,1078,560*e(t,1.2,1),52,"ink",o,8);g.text(690,1120,"ahead",42,HS,"ink",0,e(t,2,.4))
        g.al=1
    g.head(t,6,14.2,"So we compare every shift he plays.","Same player, with different teammates, against different opponents.")
    a=win(t,6.2,14.2)
    if a>0:
        g.text(110,500,"with",31,B,"grey",0,a);g.text(500,500,"against",31,B,"grey",0,a);g.text(960,500,"chances",31,B,"grey",1,a)
        for i,(p,q,v) in enumerate(R):
            o=a*e(t,6.8+i*.65,.45);y=560+i*104;dx=(1-e(t,6.8+i*.65,.45))*60
            g.circ(134+dx,y,27,"ink",o)
            for j,n in enumerate(p): g.circ(204+j*62+dx,y,23,sh(n),o)
            for j,n in enumerate(q): g.circ(524+j*56+dx,y,20,sh(n),o,6)
            g.rect(822,y-17,150*v*e(t,7.1+i*.65,.5),34,"text2",o,6)
        g.note("Illustration. The model fits every 5-on-5 shift in the league at once.",a*e(t,8,.5))
    g.head(t,14.2,20.6,"Then we take out what isn't him.","What's left is his Impact.",18.2)
    a=win(t,14.4,20.6)
    if a>0:
        x0,k=110,900;full=.9;y=590;g.text(x0,y-38,"With him on the ice",38,BM,"text2",0,a);x=x0+k*full
        rem=full
        for i,(l,v) in enumerate(seg):
            d=e(t,15.4+i*.9,.7);x2=x0+k*rem;w=k*v;yy=y+d*(120+i*105);xx=lerp(x2-w,x0,d)
            g.rect(xx,yy,w,64,"zone",a);o=a*e(t,15.8+i*.9,.4);g.text(x0+w+24,yy+44,l,37,B,"grey",0,o);rem-=v
        g.rect(x0,y,k*rem,64,"ink",a);o=e(t,18.2,.5);g.text(x0+k*rem+24,y+48,"His Impact",46,HS,"ink",0,a*o)
        g.note("Example sizes, for illustration.",a)
    g.head(t,20.6,28,"Every Impact comes with a range.","Blue when all of it is above average. Grey doesn't mean average, just that we can't tell yet.")
    a=win(t,20.8,28)
    if a>0:
        X=axis(g,1060,-.4,.8,[-.4,0,.4,.8],lambda v:"average" if v==0 else f"{v:+.1f}".replace("-","−"),0,a)
        g.line(X(0),560,X(0),1060,"mid",3,a,[8,8])
        for i,(n,s,m,se) in enumerate(IM):
            y=690+i*230;o=a*e(t,21.5+i*1.5,.5);z=Z*se;c=colour(m,z)
            w=g.wid(n,HS,46);g.rect(300,y-108,300,62,"ice",a);g.text(110,y-62,n,46,HS,"ink",0,o);g.text(126+w,y-62,s,34,B,"grey",0,o);g.text(970,y-60,f"{m:+.2f}",62,HB,c,1,o)
            rng(g,X,y,m-z,m,m+z,c,o,e(t,21.9+i*1.5,.8),40)
        g.note(f"5-on-5 only, through {DAY}. Expected goals per hour. 90% ranges.",a*e(t,22,.5))
    g.end(t,28,"Impact","How much a skater tilts the chances per hour of 5-on-5, compared with an average skater.","greyareahockey.com/model/players")
run(draw,33,"impact")
