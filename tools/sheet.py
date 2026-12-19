import sys,site,os
sys.path.append(site.getusersitepackages())
from PIL import Image,ImageDraw
out,W,H,cols=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),int(sys.argv[4]);f=sys.argv[5:]
rows=-(-len(f)//cols)
s=Image.new('RGB',(W*cols,(H+14)*rows));d=ImageDraw.Draw(s)
for i,p in enumerate(f):
    im=Image.open(p).convert('RGB').resize((W,H));x=i%cols*W;y=i//cols*(H+14);s.paste(im,(x,y+14));d.text((x,y),os.path.basename(p))
s.save(out)
