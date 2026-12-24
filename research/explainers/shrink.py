from lib import *
def pull(g,t,a,t0,prior,own,unit,X,yax,raw,est,fmt,ownlab="His own record"):
    """bar of prior (grey) + own (ink), then two markers on an axis"""
    k=860/(prior+own);o=a*e(t,t0,.5);w=k*prior*e(t,t0+.2,.8)
    g.rect(110,520,w,96,"zone",o);g.text(134,582,f"{prior} average",42,HS,"ink",0,a*e(t,t0+.8,.4))
    s=e(t,t0+1.5,.7);g.rect(110+k*prior+4+(1-s)*120,520,k*own-4,96,"ink",a*s)
    g.text(970,672,f"{ownlab}: {own} {unit}",35,BM,"text2",1,a*s)
    y=yax-70;o=a*e(t,t0+2.6,.5);g.circ(X(raw),y,17,"mid",o,6);g.text(X(raw),y-40,fmt(raw),46,HS,"grey",.5,o);g.text(X(raw),y-92,"this season",33,B,"grey",.5,o)
    m=e(t,t0+3.6,1.1);o=a*e(t,t0+3.6,.3);x=lerp(X(raw),X(est),m);g.line(X(raw)-20,y,x,y,"mid",4,o,[9,8]);g.circ(x,y,20,"ink",o)
    o=a*e(t,t0+4.6,.4);g.text(X(est),y-40,fmt(est),62,HB,"ink",.5,o);g.text(X(est),y-104,"our estimate",33,BM,"ink",.5,o)
def pair(g,t,a,l1,v1,l2,v2,mx,y=560):
    k=860/mx
    for i,(l,v,c) in enumerate(((l1,v1,"zone"),(l2,v2,"ink"))):
        o=a*e(t,.8+i*.9,.5);yy=y+i*210;g.text(110,yy-24,l,40,BM,"text2",0,o);w=k*v*e(t,.9+i*.9,.9);g.rect(110,yy,w,96,c,o,8);g.text(134,yy+66,str(v),58,HB,"ink" if i==0 else "white",0,o*e(t,1.3+i*.9,.4))
