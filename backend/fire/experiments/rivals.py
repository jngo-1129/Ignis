import sys,json,time; from pathlib import Path; from multiprocessing import Pool; from concurrent.futures import ThreadPoolExecutor
from datetime import datetime,timedelta,timezone
import numpy as np,httpx; from affine import Affine
from backend.fire import landfire,terrain,spread,benchmark; from backend.weather.nws import Wind,ARCHIVE
O=Path(sys.argv[1]) if len(sys.argv)>1 else None
def era(p):
    q=O/'era'/(p.stem+'.json')
    if q.exists(): return
    k=json.loads(str(np.load(p)['meta'])); d=datetime.fromisoformat(k['d']).date()
    for i in range(4):
        r=httpx.get(ARCHIVE,timeout=60,params=dict(latitude=k['y'],longitude=k['x'],start_date=str(d-timedelta(1)),end_date=str(d+timedelta(6)),hourly='wind_speed_10m,wind_direction_10m',timezone='UTC'))
        if r.status_code==200: q.write_text(json.dumps(r.json()['hourly'])); return
        time.sleep(5)
    raise RuntimeError(r.text[:100])
def fire(p):
    z=np.load(p); codes=z['codes']; sh=codes.shape; n=len(z['times']); T=Affine(*z['T']); c=T.a**2/1e6; t=z['times']; wx=z['wx']; out=[]
    un=lambda a:np.unpackbits(z[a],count=n*sh[0]*sh[1]).reshape(n,*sh).astype(bool); kn_,ac_,frp=un('known'),un('active'),z['frp'].astype('f4')
    F=terrain.slope_factors(z['slope'],z['aspect'],spread.NEIGHBOURS,convergence_deg=terrain.grid_convergence(T,sh)); e=json.loads((O/'era'/(p.stem+'.json')).read_text()); e0=datetime.fromisoformat(e['time'][0]+'+00:00').timestamp()
    for i in range(n-1):
        gap=(t[i+1]-t[i])/60; kn,ac=kn_[i],ac_[i]; tr=kn_[i+1]&~kn
        h=int((t[i]-z['wx0'])//3600); w=wx[:,h:h+int(gap//60)+2]
        if gap>900 or tr.sum()*c<5 or w.shape[1]<2 or np.isnan(w[:2]).any(): continue
        j=int((t[i]-e0)//3600); lo=max(0,j-8); sp=e['wind_speed_10m'][lo:j+1]; j=lo+int(np.argmax(sp)); old=Wind(e['wind_speed_10m'][j],(e['wind_direction_10m'][j]+180)%360,'')
        ws=tuple(Wind(float(s),(float(d)+180)%360,'',None if np.isnan(r) else float(r)) for s,d,_,r,_ in w.T)
        sc=spread.Scene(ignition=ac,codes=codes,propensity=landfire.fuel_factor(codes),slope=F,transform=T,wind=ws[0],seed=[],seed_time=None,burned=kn&~ac,winds=ws,offset_min=(t[i]//60)%60,heat=np.where(ac,np.clip((np.maximum(frp[i],1)/15)**.25,.1,3),1))
        out.append({m:((b&tr).sum()/((b&~kn)|tr).sum(),max((b&~kn).sum()/tr.sum(),.01),(b&tr).sum()/tr.sum()) for m,b in benchmark.forecasts(sc,kn,gap,old).items()})
    return p.stem,out
if __name__=='__main__':
    t=time.time(); (O/'era').mkdir(exist_ok=True); P=[p for p in sorted((O/'fires').glob('*.npz')) if json.loads(str(np.load(p)['meta']))['split']=='test']
    with ThreadPoolExecutor(5) as ex: list(ex.map(era,P))
    print('winds',round(time.time()-t),flush=True)
    with Pool(6) as ex: R={k:v for k,v in ex.imap_unordered(fire,P,chunksize=1) if v}
    A=[r for v in R.values() for r in v]; f={m:np.array([np.mean([r[m][0] for r in v]) for v in R.values()]) for m in A[0]}; rg=np.random.default_rng(0)
    for m in f:
        d=f['Ignis']-f[m]; b=[d[rg.integers(0,len(d),len(d))].mean() for _ in range(3000)]
        print(f"{m:24} IoU {f[m].mean():.3f} area {np.exp(np.mean([np.log(r[m][1]) for r in A])):.1f}x caught {np.mean([r[m][2] for r in A]):.0%} | Ignis wins {int((d>0).sum())}/{len(d)} fires {sum(r['Ignis'][0]>r[m][0] for r in A)}/{len(A)} win, gain {d.mean():+.3f} [{np.percentile(b,2.5):+.3f},{np.percentile(b,97.5):+.3f}]")
    print(round(time.time()-t),'s')
