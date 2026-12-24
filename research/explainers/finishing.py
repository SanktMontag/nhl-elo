from shrink import *
DR=rating("Leon Draisaitl");fv,fs=float(DR["fin"]),float(DR["fin_sd"]);kx=fv/fs**2;fx,fg=kx-50,kx*fv-50;check(fv-Z*fs>1,"Draisaitl clearly above average")   # his discounted xG and goals, worked back from the rating and its standard error
f=lambda v:f"{v:.2f}×"
def draw(g,t):
    g.base("What is Finishing?")
    g.head(t,0,6,"He scores 30 goals on 20 expected.","Is he really a 1.5× shooter, or was it a hot year?",2.6)
    a=win(t,.3,6.2)
    if a>0:
        for i,(l,n,c) in enumerate((("Goals an average finisher would score",20,"zone"),("Goals he scored",30,"ink"))):
            y=540+i*270;o=a*e(t,.7+i*1.0,.4);g.text(110,y,l,40,BM,"text2",0,o)
            for j in range(n): 
                q=e(t,.8+i*1.0+j*.03,.25);g.circ(134+(j%15)*57,y+62+(j//15)*62,22*q,c,a)
        g.text(970,1090,"1.50×",110,HB,"ink",1,a*e(t,3,.5));g.text(690,1090,"30 ÷ 20 =",56,HS,"grey",1,a*e(t,2.8,.5))
    g.head(t,6,13.4,"Hot years mostly don't last.","We took the hottest fifth of shooters each season and followed them to the next.")
    a=win(t,6.2,13.4)
    if a>0:
        y0=1060;Y=lambda v:y0-(v-1)*900
        g.line(110,y0,970,y0,"mid",3,a);g.text(970,y0+46,"1.00× is an average finisher",32,B,"grey",1,a)
        for x,l,v,t0,c in((200,"Hot year",1.47,7.2,"zone"),(590,"Next year",1.12,9.2,"ink")):
            p=e(t,t0,.9);h=y0-Y(v);g.rect(x,y0-h*p,250,h*p,c,a);g.text(x+125,Y(v)-24,f"{v:.2f}×",78,HB,"ink",.5,a*e(t,t0+.5,.4));g.text(x+125,y0+46 if x<400 else y0-h-110,l,38,BM,"text2",.5,a*e(t,t0,.4))
        g.note("Goals per expected goal, 2015-16 to 2025-26.",a*e(t,9.5,.4))
    g.head(t,13.4,21,"So every shooter starts out average.","We add 50 expected goals of average shooting to his record.")
    a=win(t,13.6,21)
    if a>0:
        X=axis(g,1100,.9,1.6,[1,1.2,1.4,1.6],lambda v:"average" if v==1 else f"{v:.1f}×",1,a);pull(g,t,a,14.2,50,20,"expected, 30 goals",X,1100,1.5,80/70,f)
        g.note("Goals per expected goal.",a)
    g.head(t,21,28,"Keep doing it, and the rating follows.","Leon Draisaitl has scored well above expected for years.")
    a=win(t,21.2,28)
    if a>0:
        k=860/kx;o=a*e(t,21.6,.4);g.rect(110,520,50*k,96,"zone",o);g.text(130,582,"50 average",40,HS,"ink",0,o);g.rect(114+50*k,520,fx*k*e(t,22,1.4)-4,96,"ink",o);g.text(970,672,f"His own record: {fg:.0f} goals on {fx:.0f} expected",35,BM,"text2",1,a*e(t,23,.5))
        X=axis(g,1100,.9,1.6,[1,1.2,1.4,1.6],lambda v:"average" if v==1 else f"{v:.1f}×",1,a);g.line(X(1),850,X(1),1100,"mid",3,a,[8,8])
        o=a*e(t,23.6,.5);rng(g,X,1000,fv-Z*fs,fv,fv+Z*fs,"blue",o,e(t,23.8,.9),44);g.text(X(fv),935,f"{fv:.2f}×",84,HB,"blue",.5,o);g.text(X(fv),842,"Leon Draisaitl",40,HS,"ink",.5,o)
        g.note(f"Since 2021-22, older seasons counting less. Through {DAY}. 90% range.",a*e(t,23.8,.4))
    g.end(t,28,"Finishing","Goals per expected goal on a skater's own shots, once luck is allowed for.","greyareahockey.com/model/finishing")
run(draw,33,"finishing")
