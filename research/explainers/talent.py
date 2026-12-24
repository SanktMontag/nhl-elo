from shrink import *
SR=rating("Igor Shesterkin");sx,sa,sv,sm=float(SR["gk_xga"]),float(SR["gk_ga"]),float(SR["gk_saved_per100"]),Z*100*float(SR["gk_q_sd"]);check(sv-sm>0 and sx>500,"Shesterkin clearly above average, his own record outweighing the 500")
f=lambda v:"0" if round(v,1)==0 else f"{v:+.0f}" if abs(v)>=11.9 or v==round(v) else f"{v:+.1f}"
def draw(g,t):
    g.base("What is Talent?")
    g.head(t,0,6,"A goalie allows 20 fewer goals than expected.","A great season. But how much of it was skill?",2.6)
    a=win(t,.3,6.2)
    if a>0:
        pair(g,t,a,"Goals an average goalie would allow",165,"Goals he allowed",145,165);k=860/165
        o=a*e(t,2.8,.5);x=110+145*k;g.rect(x+3,770,20*k-6,96,"mid",o,6,stroke=4);g.text(970,925,"20 saved",42,HS,"ink",1,o)
    g.head(t,6,13,"Results swing a lot. Skill doesn't.","Most of what separates goalies in a single season is luck.",8.6)
    a=win(t,6.2,13)
    if a>0:
        y=1050;q=g.c;g.line(110,y,970,y,"zone",3,a)
        for sd,h,c,t0,al in((195,300,"zone",6.7,.75),(62,470,"ink",8.8,.9)):
            p=e(t,t0,1);q.new_path();q.move_to(110,y)
            for x in range(110,971,4): q.line_to(x,y-h*p*math.exp(-.5*((x-540)/sd)**2))
            q.line_to(970,y);q.close_path();g.col(c,al*a*p);q.fill()
        g.text(110,790,"One season's",37,BM,"grey",0,a*e(t,7.3));g.text(110,834,"results",37,BM,"grey",0,a*e(t,7.3));g.text(650,650,"True skill",44,HS,"ink",0,a*e(t,9.4))
        g.text(110,y+48,"worse",32,B,"grey",0,a);g.text(540,y+48,"average",32,B,"grey",.5,a);g.text(970,y+48,"better",32,B,"grey",1,a);g.note("Sketch, not to scale.",a)
    g.head(t,13,20.6,"So every goalie starts out average.","We add 500 expected goals of average goaltending to his record.")
    a=win(t,13.2,20.6)
    if a>0:
        X=axis(g,1100,-3,15,[0,5,10,15],lambda v:"average" if v==0 else f"+{v}",0,a);pull(g,t,a,13.8,500,165,"expected, 145 allowed",X,1100,20/1.65,(1-645/665)*100,f)
        g.note("Goals saved per 100 expected.",a)
    g.head(t,20.6,27.6,"Keep doing it, and the rating follows.","Igor Shesterkin's record since 2021-22 now outweighs the average part.")
    a=win(t,20.8,27.6)
    if a>0:
        k=860/(500+sx);o=a*e(t,21.2,.4);g.rect(110,520,500*k,96,"zone",o);g.text(130,582,"500 average",40,HS,"ink",0,o);g.rect(114+500*k,520,sx*k*e(t,21.6,1.6)-4,96,"ink",o);g.text(970,672,f"His own record: {sx:.0f} expected, {sa:.0f} allowed",35,BM,"text2",1,a*e(t,22.8,.5))
        X=axis(g,1100,-3,18,[0,5,10,15],lambda v:"average" if v==0 else f"+{v}",0,a);g.line(X(0),850,X(0),1100,"mid",3,a,[8,8])
        o=a*e(t,23.4,.5);rng(g,X,1000,sv-sm,sv,sv+sm,"blue",o,e(t,23.6,.9),44);g.text(X(sv),935,f"{sv:+.1f}",84,HB,"blue",.5,o);g.text(X(sv),842,"Igor Shesterkin",40,HS,"ink",.5,o)
        g.note(f"Goals saved per 100 expected, through {DAY}. 90% range.",a*e(t,23.6,.4))
    g.end(t,27.6,"Talent","Goals saved per 100 expected goals, compared with an average goalie, once luck is allowed for.","greyareahockey.com/model/goalie-talent")
run(draw,32.6,"talent")
