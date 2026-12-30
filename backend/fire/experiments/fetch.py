"""Fire list (split by year, fixed here) then per-fire arrays. Resumable."""
import sys,json,os,time,random,threading
from datetime import datetime,timedelta,timezone,date
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import numpy as np,httpx
from backend.fire import firms,landfire,terrain,spread,benchmark,wfigs
O=Path(sys.argv[1]); firms.CACHE_DIR=landfire.CACHE_DIR=O/'cache'
LIST=O/'list.json'
def fires():
    out=[];off=0
    while True:
        r=httpx.get(f"{wfigs.BASE}/WFIGS_Incident_Locations/FeatureServer/0/query",timeout=90,params=dict(
            where="IncidentSize>=5000 AND IncidentTypeCategory='WF' AND FireDiscoveryDateTime>=DATE '2018-04-05' AND FireDiscoveryDateTime<DATE '2026-09-20'",
            outFields='IncidentName,IncidentSize,FireDiscoveryDateTime,IrwinID,POOState',outSR=4326,orderByFields='IrwinID',resultOffset=off,resultRecordCount=1000,f='json')).json()['features']
        out+=r; off+=len(r)
        if len(r)<1000: break
    old=[(b,date.fromisoformat(s)) for b,s,_ in list(benchmark.DEV.values())+list(benchmark.TEST.values())]
    keep=[]
    for f in out:
        a,g=f['attributes'],f.get('geometry') or {}
        x,y=g.get('x'),g.get('y')
        if x is None or not(-124.8<x<-67 and 25<y<49): continue
        d=datetime.fromtimestamp(a['FireDiscoveryDateTime']/1000,timezone.utc)
        # anything near a benchmark fire in space and within 3 weeks is that fire or its neighbour
        if any(b[0]-.4<x<b[2]+.4 and b[1]-.4<y<b[3]+.4 and abs((d.date()-s).days)<21 for b,s in old): continue
        if any(abs(k['x']-x)<.35 and abs(k['y']-y)<.35 and abs((datetime.fromisoformat(k['d'])-d).days)<6 for k in keep): continue
        keep.append(dict(id=a['IrwinID'].strip('{}')[:8],name=a['IncidentName'],acres=a['IncidentSize'],x=x,y=y,d=d.isoformat(),state=a['POOState'],split='test' if d.year>=2024 else 'train'))
    R=random.Random(1); tr=[k for k in keep if k['split']=='train']; te=[k for k in keep if k['split']=='test']
    R.shuffle(tr);R.shuffle(te); return tr[:420]+te[:200],len(tr),len(te)
V=('wind_speed_10m','wind_direction_10m','wind_gusts_10m','relative_humidity_2m','temperature_2m')
stop=threading.Event(); gate=threading.Lock(); seen=[0.]
def quota():
    """Hold every worker while the shared key is past 70%: the live app uses it too."""
    with gate:
        while time.time()-seen[0]>4:
            r=httpx.get('https://firms.modaps.eosdis.nasa.gov/mapserver/mapkey_status/',params={'MAP_KEY':firms.map_key()},timeout=30).json()
            if r['current_transactions']<3500: seen[0]=time.time()
            else: time.sleep(15)
def one(k):
    p=O/'fires'/f"{k['id']}.npz"
    if p.exists() or (O/'fires'/f"{k['id']}.skip").exists(): return 'have'
    if stop.is_set(): return 'stopped'
    skip=lambda why:((O/'fires'/f"{k['id']}.skip").write_text(why),'skip '+why)[1]
    box=(round(k['x']-.28,4),round(k['y']-.22,4),round(k['x']+.28,4),round(k['y']+.22,4)); d0=datetime.fromisoformat(k['d']).date()
    quota()
    hs=firms.fetch_many(firms.ARCHIVE_SOURCES,bbox=box,start_date=d0,days=5)
    if len(hs)<12: return skip('few detections')
    P=.06; b=(max(box[0],min(h.lon for h in hs)-P),max(box[1],min(h.lat for h in hs)-P),min(box[2],max(h.lon for h in hs)+P),min(box[3],max(h.lat for h in hs)+P))
    G=benchmark.overpasses(hs)
    if len(G)<3: return skip('few passes')
    codes,prof=landfire.fetch('fuel',bbox=b,vintage=landfire.vintage_for(datetime.fromisoformat(k['d']))); T,sh=prof['transform'],codes.shape
    m=lambda gs:spread.seed_from_hotspots([h for g in gs for h in g],T,sh)
    masks=[m(G[:i+1]) for i in range(len(G))]; c=T.a**2/1e6
    if max((b2&~a).sum()*c for a,b2 in zip(masks,masks[1:]))<5: return skip('no growth')
    slope=landfire.fetch('slope',bbox=b)[0]; asp=landfire.fetch('aspect',bbox=b)[0]
    la,lo=float(np.median([h.lat for h in hs])),float(np.median([h.lon for h in hs]))
    r=httpx.get('https://historical-forecast-api.open-meteo.com/v1/forecast',timeout=60,params=dict(latitude=la,longitude=lo,start_date=str(d0-timedelta(1)),end_date=str(d0+timedelta(6)),timezone='UTC',models='gfs_hrrr',hourly=','.join(V))); r.raise_for_status(); w=r.json()['hourly']
    frp=[]
    for g in G:   # raw power, same footprint as the seed
        a=np.zeros(sh,'float32'); tr=spread.Transformer.from_crs(4326,5070,always_xy=True)
        for h in g:
            x,y=tr.transform(h.lon,h.lat); q,s=int((x-T.c)/T.a),int((y-T.f)/T.e)
            if 0<=s<sh[0] and 0<=q<sh[1]:
                z=(slice(max(0,s-2),s+3),slice(max(0,q-2),q+3)); a[z]=np.maximum(a[z],h.frp)
        frp.append(a)
    tmp=p.with_suffix('.part.npz')
    np.savez_compressed(tmp,meta=json.dumps(k),codes=codes,slope=slope,aspect=asp,T=np.array(T)[:6],known=np.packbits(np.stack(masks),axis=None),active=np.packbits(np.stack([m([g]) for g in G]),axis=None),
        frp=np.stack(frp).astype('float16'),times=np.array([g[-1].acq_time.timestamp() for g in G]),counts=np.array([len(g) for g in G]),wx=np.array([[np.nan if v is None else v for v in w[n]] for n in V],'float32'),wx0=datetime.fromisoformat(w['time'][0]+'+00:00').timestamp())
    os.replace(tmp,p); return 'ok'
if __name__=='__main__':
    # fires.json is the list used; copy it to <dir>/list.json to repeat exactly
    if not LIST.exists():
        L,a,b=fires(); LIST.write_text(json.dumps(L)); print('eligible train',a,'test',b,flush=True)
    L=json.loads(LIST.read_text()); L=[x for p in zip(L[:200],L[-200:]) for x in p]+L[200:-200]; n={};t=time.time();bad=0
    def safe(k):
        for i in range(3):
            try: return one(k)
            except Exception as e:
                err=f'{type(e).__name__} {str(e)[:90]}'
                time.sleep(4*(i+1))
        return 'ERR '+err
    with ThreadPoolExecutor(4) as ex:
        for i,r in enumerate(ex.map(safe,L)):
            n[r]=n.get(r,0)+1
            if r.startswith('ERR'):
                bad+=1; print(r,flush=True)
                if bad>40: stop.set()
            if i%50==49: print(i+1,round(time.time()-t),n,flush=True)
    print('DONE',round(time.time()-t),n)
