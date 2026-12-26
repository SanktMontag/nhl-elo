"""Drawing helpers for the explainer films: palette, text, rink, ranges, the opening cover and the encoder. See README.md."""
import cairocffi as K, math, subprocess, sys, os
from facts import *
W,H,FPS=1080,1350,30
TALL=os.environ.get('TALL')=='1';OH=1920 if TALL else H;OY=235 if TALL else 0;SUF='_tall' if TALL else '_'+os.environ['SITE'] if os.environ.get('SITE') else ''
C=dict(ice="#F5F8FB",ink="#13202F",text2="#3B4752",grey="#5F6B76",gm="#6B7782",line="#DCE2E8",zone="#C9D0D7",mid="#8A949E",blue="#1D5FD1",red="#C8252C",white="#FFFFFF")
LIGHT=dict(C);SITE=os.environ.get("SITE")   # "light" or "dark": the versions embedded on the site
if SITE=="dark": C.update(ice="#1C1F23",ink="#F1F3F5",text2="#CED4DA",grey="#A6ADB5",gm="#A6ADB5",line="#353A40",zone="#4A5159",mid="#868E96",blue="#7AA6F3",red="#F07A7F",white="#14171A")
HB=("Barlow Semi Condensed",1);HS=("Barlow Semi Condensed SemiBold",0);B=("Barlow",0);BM=("Barlow Medium",0);BS=("Barlow SemiBold",0)
def rgb(c): c=C.get(c,c);return tuple(int(c[i:i+2],16)/255 for i in(1,3,5))
def cl(x): return max(0.,min(1.,x))
def e(t,a,d=.6):   # ease 0..1 starting at a, lasting d
    x=cl((t-a)/d);return x*x*(3-2*x)
def win(t,a,b,f=.4): return e(t,a,f)*(1-e(t,b-f,f))
def lerp(a,b,x): return a+(b-a)*x
class G:
    def __init__(s): s.sf=K.ImageSurface(K.FORMAT_ARGB32,W,OH);s.c=K.Context(s.sf);s.c.translate(0,OY);s.al=1
    def col(s,c,a=1): s.c.set_source_rgba(*rgb(c),a*s.al)
    def font(s,f,z): s.c.select_font_face(f[0],K.FONT_SLANT_NORMAL,K.FONT_WEIGHT_BOLD if f[1] else K.FONT_WEIGHT_NORMAL);s.c.set_font_size(z)
    def wid(s,t,f,z): s.font(f,z);return s.c.text_extents(t)[4]
    def text(s,x,y,t,z=34,f=B,c="ink",an=0,a=1):
        if a*s.al<=.003:return
        s.font(f,z);w=s.c.text_extents(t)[4];s.c.move_to(x-w*an,y);s.col(c,a);s.c.show_text(t);return w
    def para(s,x,y,t,z,f,c,mx,lh,a=1,an=0):
        ls=[];cur=""
        for w in t.split():
            n=(cur+" "+w).strip()
            if s.wid(n,f,z)>mx and cur: ls.append(cur);cur=w
            else: cur=n
        ls.append(cur)
        for i,l in enumerate(ls): s.text(x,y+i*lh,l,z,f,c,an,a)
        return y+len(ls)*lh
    def rect(s,x,y,w,h,c="ink",a=1,r=0,stroke=0):
        if w<=0 or h<=0 or a<=0:return
        r=min(r,w/2,h/2);q=s.c;q.new_path()
        if r:
            for cx,cy,k in((x+w-r,y+r,-1),(x+w-r,y+h-r,0),(x+r,y+h-r,1),(x+r,y+r,2)): q.arc(cx,cy,r,k*math.pi/2,(k+1)*math.pi/2)
            q.close_path()
        else: q.rectangle(x,y,w,h)
        s.col(c,a)
        if stroke: q.set_line_width(stroke);q.stroke()
        else: q.fill()
    def circ(s,x,y,r,c="ink",a=1,stroke=0):
        if r<=0 or a<=0:return
        s.c.new_path();s.c.arc(x,y,r,0,2*math.pi);s.col(c,a)
        if stroke: s.c.set_line_width(stroke);s.c.stroke()
        else: s.c.fill()
    def line(s,x1,y1,x2,y2,c="line",w=3,a=1,dash=None):
        if a<=0:return
        s.c.new_path();s.c.move_to(x1,y1);s.c.line_to(x2,y2);s.col(c,a);s.c.set_line_width(w);s.c.set_dash(dash or []);s.c.stroke();s.c.set_dash([])
    def rink(s,ox,oy,k,a=1):  # attacking half, net on top; k px per foot; returns mapper
        q=s.c;m=lambda x,y:(ox+(y+42.5)*k,oy+(100-x)*k);wd=85*k;ht=75*k;r=28*k
        def out():
            q.new_path();q.move_to(ox,oy+ht);q.line_to(ox,oy+r);q.arc(ox+r,oy+r,r,math.pi,1.5*math.pi);q.arc(ox+wd-r,oy+r,r,1.5*math.pi,2*math.pi);q.line_to(ox+wd,oy+ht)
        out();s.col("white",a);q.fill()
        lw=max(1.5,.35*k)
        def st(c="zone",w=lw): s.col(c,a);q.set_line_width(w);q.stroke()
        q.new_path();q.move_to(*m(89,-36.8));q.line_to(*m(89,36.8));st()
        for y in(-22,22):
            q.new_path();q.arc(*m(69,y),15*k,0,2*math.pi);st();s.circ(*m(69,y),.9*k,"zone",a)
        q.new_path();q.arc(*m(89,0),6*k,0,math.pi);st()
        q.new_path();q.move_to(*m(25,-42.5));q.line_to(*m(25,42.5));st(w=1.2*k)
        x,y=m(92.3,-3);s.rect(x,y,6*k,3.3*k,"mid",a,stroke=lw*1.3)
        out();st("mid",lw*1.5);return m
    def mark(s,x,y,w):
        k=w/64;s.rect(x+k,y+k,62*k,38*k,"white",1,9*k);s.rect(x+19*k,y+2*k,26*k,36*k,"zone")
        for a in(14,45): s.rect(x+a*k,y+2*k,5*k,36*k,"blue")
        s.rect(x+31.25*k,y+2*k,1.5*k,36*k,"red");s.rect(x+k,y+k,62*k,38*k,"ink",1,9*k,stroke=2*k)
    def base(s,kick,note=""):
        s.al=1;s.c.set_source_rgb(*rgb("ice"));s.c.paint()
        s.mark(64,60,74);w=s.text(154,97,"Grey ",42,HS);s.text(154+w,97,"Area",42,HS,"gm");s.text(1016,95,kick,30,BM,"grey",1)
        s.line(64,1262,1016,1262,"line",2);s.text(64,1303,"Not affiliated with the NHL.",25,B,"grey");s.text(1016,1303,"greyareahockey.com",25,BM,"grey",1)
    def head(s,t,a,b,h,sub=None,subat=None):
        o=win(t,a,b)
        if o<=0:return
        dy=(1-e(t,a,.5))*22;y=s.para(64,205+dy,h,68,HB,"ink",952,74,o)
        if sub: s.para(64,y-6+dy,sub,37,B,"text2",952,47,o*e(t,(a+.7) if subat is None else subat,.5))
    def note(s,t,a=1): s.text(64,1234,t,27,B,"grey",0,a)
    def end(s,t,a,term,defn,url):
        o=e(t,a,.6)
        if o<=0:return
        dy=(1-o)*26;s.text(64,470+dy,term,150,HB,"ink",0,o)
        y=s.para(64,570+dy,defn,56,BM,"text2",952,72,o*e(t,a+.35,.6))
        o2=0 if SITE else e(t,a+1.1,.6);s.rect(64,y+20,s.wid(url,BS,40)+64,88,"ink",o2,14);s.text(96,y+78,url,40,BS,"white",0,o2)
        s.text(64,1130,"Blue or red when it's clear.",42,HS,"ink",0,e(t,a+1.8));s.text(64,1182,"Grey when it isn't.",42,HS,"gm",0,e(t,a+2.1))
def axis(g,y,lo,hi,ticks,fmt,avg,a=1,x0=110,x1=970,label="average"):
    X=lambda v:x0+(v-lo)/(hi-lo)*(x1-x0)
    g.line(x0,y,x1,y,"zone",3,a)
    for v in ticks: g.line(X(v),y-8,X(v),y+8,"zone",3,a);g.text(X(v),y+48,fmt(v),29,B,"grey",.5,a)
    return X
def rng(g,X,y,lo,m,hi,c,a,grow=1,h=34):
    l=X(m)+(X(lo)-X(m))*grow;r=X(m)+(X(hi)-X(m))*grow;g.rect(l,y-h/2,r-l,h,c,a*.3,h/2);g.rect(X(m)-5,y-h/2-9,10,h+18,c,a,4)
# The opening cover: apps such as Discord, X and iMessage show a video's first frame as its preview, so frame 0 has to say what it is.
# name: (title, hook, moment in the film whose picture is shown, top of that picture)
COVER={"intro":("Hockey numbers, honestly.","Who's clearly good, who isn't, and who we can't call yet.",6.5,420),
"xg":("What is xG?","Not every shot is equal.",12.5,460),"impact":("What is Impact?","Him, or the company he keeps?",13,440),
"talent":("What is Talent?","How much of a great season was skill?",12,540),"finishing":("What is Finishing?","30 goals on 20 expected. Skill, or a hot year?",12.5,440),
"gsax":("What is GSAx?","Same save percentage. Different night.",21,430),"xgf":("What is xGF%?","Your share of the chances.",7.6,440),"rel":("What is Rel xGF%?","Same 51%. Two different seasons.",13.5,440),
"call":("Who was better?","The Jets won, 4–3. Here's how we call it.",19.8,420),"breakdown":("A big night. For him?","How we build the player breakdown.",19,485),
"pelo":("What is player ELO?","What one player is worth to his team.",7.8,440),
"elo":("What is ELO?","They won, and their rating went down.",5.8,470),"shape":("What is team shape?","About the same total. Different build.",16.8,455),
"odds":("Will Buffalo make it?","Where our season odds come from.",16.4,400),"roles":("What are player roles?","How he plays, not how good he is.",12.2,440)}
HOLD,FADE=1.5,.4
# The still cards for social posts. A card has to make sense on its own, so it carries the definition, not a teaser.
# name: (title, definition, moment in the film whose picture is shown, top of that picture)
_buf=next(r for r in rows(V2/"simulation.csv") if r["Abbrev"]=="BUF")
CARD={"intro":("Hockey numbers, honestly.","We rate NHL skaters, then say how sure we are. Most are too close to average to call yet.",-1,400),
"xg":("What is xG?","How often a shot like that goes in. Each dot is one shot; dark dots are goals.",12.5,460),
"impact":("What is Impact?","How much a skater tilts the chances, once linemates and opponents are taken out.",19.8,510),
"talent":("What is Talent?","Goals a goalie saves per 100 expected, once luck is allowed for. One great season moves it a little.",20,500),
"finishing":("What is Finishing?","Goals per expected goal, once luck is allowed for. The hottest shooters mostly cool off.",12.5,440),
"gsax":("What is GSAx?","Goals saved above expected. Joel Hofer faced 28 shots and allowed 3 goals twice. One night was harder.",13.4,450),
"xgf":("What is xGF%?","Your team's share of the chances at 5-on-5.",14.2,460),
"rel":("What is Rel xGF%?","His team's share of the chances with him on the ice, minus its share with him on the bench.",20.8,488),
"call":("Who was better?","The Jets won, 4\u20133. Replay the same shots and the Flyers win 9 times in 10.",19.8,420),
"breakdown":("A big night. For him?","Dots are Matvei Michkov's other games. The bar is December 8, well past his usual range.",19,485),
"pelo":("What is player ELO?","What one player adds to his team, in the same points as team ELO. Change the goalie, change the odds.",-1,430),
"elo":("What is ELO?","How strong a team is with its usual lineup. The Jets won 4\u20133, but their base rating went down.",29.3,440),
"shape":("What is team shape?","Every skater lined up by Impact. These two add up to about the same, built differently.",16.8,455),
"odds":("Will Buffalo make it?",f"They have {_buf['PTS']} points. We played out the rest of the season 10,000 times.",27.6,440),
"roles":("What are player roles?","How a skater plays, not how good he is. Forwards fall into six groups.",-1,400)}
def cards(draw,name):
    ti,df,pt,top=CARD[name];p=G();draw(p,pt);p.sf.flush();bot=1250;(BUILD/"cards").mkdir(exist_ok=True)
    g=G();g.base("What we do" if name=="intro" else "Explained");z=112
    while g.wid(ti,HB,z)>952: z-=2
    g.text(64,238,ti,z,HB);y=g.para(64,304,df,40,BM,"text2",952,50)
    check(y-34<=top,f"{name}: the card's definition runs into its picture (shorten it)")
    c=g.c;c.save();c.rectangle(0,top,W,bot-top);c.clip();c.set_source_surface(p.sf,0,0);c.paint();c.restore();g.sf.write_to_png(str(BUILD/"cards"/f"{name}-portrait.png"))
    # wide: Discord, and the link preview for the section's page
    w,h=1200,630;g.sf=K.ImageSurface(K.FORMAT_ARGB32,w,h);g.c=c=K.Context(g.sf);c.set_source_rgb(*rgb("ice"));c.paint()
    g.mark(48,40,56);x=g.text(116,68,"Grey ",32,HS);g.text(116+x,68,"Area",32,HS,"gm")
    y=g.para(48,190,ti,72,HB,"ink",430,76);g.para(48,y+2,df,31,BM,"text2",430,41)
    g.text(48,592,"greyareahockey.com",22,BM,"grey");g.text(1152,592,"Not affiliated with the NHL.",20,B,"grey",1)
    s=min(.62,510/(bot-top));c.save();c.translate(1168-1030*s,44+(510-(bot-top)*s)/2);c.scale(s,s);c.rectangle(40,0,1010,bot-top);c.clip();c.set_source_surface(p.sf,0,-top);c.get_source().set_filter(K.FILTER_BEST);c.paint();c.restore()
    g.sf.write_to_png(str(BUILD/"cards"/f"{name}-landscape.png"))
def run(draw,dur,name):
    BUILD.mkdir(exist_ok=True)
    if sys.argv[1:]==["card"]: return cards(draw,name)
    ti,hk,pt,top=COVER[name];name+=SUF;g=G();cv=G();p2=G();draw(p2,pt);p2.sf.flush()
    cv.base("What we do" if name.startswith("intro") else "Explained");z=128
    while cv.wid(ti,HB,z)>952: z-=2
    cv.text(64,250,ti,z,HB);cv.para(64,322,hk,48,BM,"text2",952,58)
    c=cv.c;c.save();c.rectangle(0,top,W,1200-top);c.clip();c.set_source_surface(p2.sf,0,-OY);c.paint();c.restore();cv.sf.flush()
    def frame(t):
        draw(g,max(0,t-HOLD))
        if t<HOLD+FADE: g.c.set_source_surface(cv.sf,0,-OY);g.c.paint_with_alpha(1-e(t,HOLD,FADE))
    if len(sys.argv)>2 and sys.argv[1]=="still":
        for t in map(float,sys.argv[2].split(",")): frame(t);g.sf.write_to_png(str(BUILD/f"still_{name}_{t:05.1f}.png"))
        return
    dur+=HOLD
    p=subprocess.Popen(["ffmpeg","-y","-v","error","-f","rawvideo","-pix_fmt","bgra","-s",f"{W}x{OH}","-r",str(FPS),"-i","-","-c:v","libx264","-crf",("25" if SITE else "18"),"-preset",("slow" if SITE else "veryfast"),"-pix_fmt","yuv420p","-colorspace","bt709","-color_primaries","bt709","-color_trc","bt709","-vf",("scale=720:900:flags=lanczos:out_color_matrix=bt709" if SITE else "scale=out_color_matrix=bt709"),"-movflags","+faststart",str(BUILD/f"tmp_{name}.mp4")],stdin=subprocess.PIPE)
    for i in range(int(dur*FPS)): frame(i/FPS);g.sf.flush();p.stdin.write(g.sf.get_data())
    p.stdin.close()
    if p.wait()==0: os.rename(BUILD/f"tmp_{name}.mp4",BUILD/f"{name}.mp4")
