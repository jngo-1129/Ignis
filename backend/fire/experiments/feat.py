"""Per-window candidate cells, features, label and the shipped model's answer."""
import sys,json,time; from pathlib import Path; from multiprocessing import Pool
import numpy as np; from affine import Affine
from scipy.ndimage import distance_transform_edt as edt, uniform_filter as uf
from backend.fire import landfire,terrain,spread; from backend.weather.nws import Wind
O=Path(sys.argv[1]) if len(sys.argv)>1 else None
NAMES=('arr ratio|arr min|d active|d old|cos wind|sin wind|frp near|frp near / med|known 600m|known 2km|active 600m|burnable 600m|fuel factor|fuel group|slope|uphill|wind mean|wind max|gust max|push|rh mean|rh min|temp mean|gap|hour|active km2|known km2|prev growth|prev ratio|days|frp max|frp med|frp sum|cells in reach').split('|')
def fire(p):
    out=O/'feat'/p.name
    if out.exists(): return 0
    z=np.load(p); k=json.loads(str(z['meta'])); codes=z['codes']; sh=codes.shape; n=len(z['times']); T=Affine(*z['T']); cell=T.a; c=cell**2/1e6
    un=lambda a:np.unpackbits(z[a],count=n*sh[0]*sh[1]).reshape(n,*sh).astype(bool)
    known,active=un('known'),un('active'); frp=z['frp'].astype('float32'); wx=z['wx']; t=z['times']; conv=terrain.grid_convergence(T,sh)
    F=terrain.slope_factors(z['slope'],z['aspect'],spread.NEIGHBOURS,convergence_deg=conv)
    burn=landfire.burnable(codes); fac=landfire.fuel_factor(codes); grp=np.digitize(codes,[91,92,98,101,121,141,161,181,201,210]); b6=uf(burn,5)
    sl=np.tan(np.radians(np.clip(z['slope'],0,55))); up=np.radians(z['aspect'].astype(float)+180-conv); flat=z['aspect']==-1
    X,Y,W,I=[],[],[],[]
    for i in range(n-1):
        gap=(t[i+1]-t[i])/60; kn,ac=known[i],active[i]; tr=known[i+1]&~kn
        if gap>900 or not ac.any(): continue
        h=int((t[i]-z['wx0'])//3600); H=slice(h,h+int(gap//60)+2); w=wx[:,H]
        if w.shape[1]<2 or np.isnan(w[:2]).any(): continue
        winds=tuple(Wind(float(s),(float(d)+180)%360,'',None if np.isnan(r) else float(r)) for s,d,_,r,_ in w.T)
        off=(t[i]//60)%60
        heat=np.where(ac,np.clip((np.maximum(frp[i],1)/15)**.25,.1,3),1)
        sc=spread.Scene(ignition=ac,codes=codes,propensity=fac,slope=F,transform=T,wind=winds[0],seed=[],seed_time=None,burned=kn&~ac,winds=winds,offset_min=off,heat=heat)
        arr=spread.project(sc,gap*2.5)
        d,(ia,ja)=edt(~ac,return_indices=True); d*=cell/1000
        # the learned model may also claim nearby ground the physics thinks is slow
        cand=~kn&((arr<=gap*2.5)|(d<1.0)); r,q=np.nonzero(cand)
        dm=(ia[r,q],ja[r,q]); dy,dx=dm[0]-r,q-dm[1]; th=np.arctan2(dx,dy)                      # grid bearing active->cell
        u=np.mean([x.speed_kmh*np.exp(1j*np.radians(x.toward_deg-conv)) for x in winds]); wa=np.angle(u)
        old=kn&~ac; do=edt(~old)*cell/1000 if old.any() else np.full(sh,99.)
        fn=frp[i][dm]; med=float(np.median(frp[i][ac])); pg=(known[i]&~known[i-1]).sum()*c if i else np.nan; a0=active[i-1].sum()*c if i else np.nan
        A=np.where(np.isfinite(arr),arr,gap*5)[r,q]; m=len(r); g=lambda v:np.full(m,v,'float32')
        rh=w[3]; cols=[A/gap,A,d[r,q],do[r,q],np.cos(th-wa),np.sin(th-wa),fn,fn/(med+1),uf(kn.astype('f4'),5)[r,q],uf(kn.astype('f4'),17)[r,q],uf(ac.astype('f4'),5)[r,q],b6[r,q],fac[r,q],grp[r,q],sl[r,q],np.where(flat[r,q],0,sl[r,q]*np.cos(th-up[r,q])),
          g(w[0].mean()),g(w[0].max()),g(np.nanmax(w[2]) if not np.isnan(w[2]).all() else np.nan),g(abs(u)),g(np.nanmean(rh) if not np.isnan(rh).all() else np.nan),g(np.nanmin(rh) if not np.isnan(rh).all() else np.nan),g(np.nanmean(w[4]) if not np.isnan(w[4]).all() else np.nan),
          g(gap),g((t[i]/3600+k['x']/15)%24),g(ac.sum()*c),g(kn.sum()*c),g(pg),g(pg/(a0+1) if i else np.nan),g((t[i]-t[0])/86400),g(frp[i].max()),g(med),g(frp[i][ac].sum()),g(m*c)]
        X.append(np.stack([np.asarray(v,'float32') for v in cols],1)); Y.append(tr[r,q]); W.append(g(len(I)))
        ph=(arr<=gap)&~kn
        I.append((tr.sum()*c,(tr&cand).sum()*c,ph.sum()*c,(ph&tr).sum()*c,c,gap,i))
    if I: np.savez(out,X=np.concatenate(X),y=np.concatenate(Y),w=np.concatenate(W).astype(int),info=np.array(I),meta=json.dumps(k))
    return len(I)
def safe(p):
    try: return fire(p)
    except Exception as e: return f'{p.name} {type(e).__name__} {e}'
if __name__=='__main__':
    (O/'feat').mkdir(exist_ok=True); t=time.time(); P=sorted(x for x in (O/'fires').glob('*.npz') if '.part' not in x.name)
    if len(sys.argv)>2: P=P[:int(sys.argv[2])]
    with Pool(6) as ex: r=list(ex.imap_unordered(safe,P,chunksize=2))
    print(len(P),'fires',sum(x for x in r if isinstance(x,int)),'windows',[x for x in r if isinstance(x,str)][:5],round(time.time()-t),'s')
