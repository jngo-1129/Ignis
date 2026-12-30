"""Cross-validate inside the TRAIN years only."""
import sys,json,time; from pathlib import Path
import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier as HGB
O=Path(sys.argv[1])
def load(split):
    D=[]
    for p in sorted((O/'feat').glob('*.npz')):
        z=np.load(p); k=json.loads(str(z['meta']))
        if k['split']!=split: continue
        D.append(dict(k=k,X=z['X'],y=z['y'],w=z['w'],info=z['info'],id=k['id']))
    return D
def sample(D,rng,per=1000,wt='sqrt'):
    X,Y,W=[],[],[]
    for f in D:
        for j in range(len(f['info'])):
            ix=np.flatnonzero(f['w']==j)
            if not len(ix): continue
            s=ix if len(ix)<=per else rng.choice(ix,per,False)
            km=f['info'][j][0]; size=len(ix)*f['info'][j][4]
            v={'flat':size,'sqrt':size/np.sqrt(size),'iou':size/(km+10)}[wt]     # weight of the whole window
            X.append(f['X'][s]); Y.append(f['y'][s]); W.append(np.full(len(s),v/len(s)))
    W=np.concatenate(W); return np.concatenate(X),np.concatenate(Y),W/W.mean()
def cut(p,mode):
    """mask from probabilities. number = threshold; 'exp' = the cut that maximises expected IoU"""
    if isinstance(mode,float): return p>=mode
    o=np.argsort(-p); s=p[o]; cs=np.cumsum(s)
    if mode!='exp':                       # 'x2': the likeliest cells, twice the expected burned count
        m=np.zeros(len(p),bool); m[o[:int(round(cs[-1]*float(mode[1:])))]]=True; return m
    e=cs/(np.arange(1,len(p)+1)+(cs[-1]-cs)); m=np.zeros(len(p),bool); m[o[:np.argmax(e)+1]]=True; return m
def score(D,P,mode):
    """rows: fire, true km2, predicted km2, hit km2"""
    R=[]
    for a,(f,p) in enumerate(zip(D,P)):
        for j,(tr,ct,pp,ph,c,g,i) in enumerate(f['info']):
            ix=f['w']==j; m=cut(p[ix],mode) if ix.any() else np.zeros(0,bool); R.append((a,tr,m.sum()*c,(m&f['y'][ix]).sum()*c,pp,ph))
    return np.array(R)
def summary(R,cols=(2,3)):
    pr,h=R[:,cols[0]],R[:,cols[1]]; tr=R[:,1]; big=tr>=5; i=h/np.maximum(tr+pr-h,1e-9)
    fires=np.unique(R[big,0]); mf=np.array([i[big&(R[:,0]==f)].mean() for f in fires]); q=~big
    return dict(iou=mf.mean(),area=np.exp(np.log(np.maximum(pr[big],.1)/tr[big]).mean()),caught=(h[big]/tr[big]).mean(),pooled=h.sum()/(tr.sum()+pr.sum()-h.sum()),quiet=pr[q].mean() if q.any() else 0,n=int(big.sum()),fires=len(fires))
def line(n,s): print(f"{n:34} IoU {s['iou']:.3f}  area {s['area']:.1f}x  caught {s['caught']:.0%}  pooled {s['pooled']:.3f}  quiet-window km2 {s['quiet']:.1f}  ({s['fires']} fires {s['n']} win)",flush=True)
def folds(D,k=4):
    # neighbours in space and time stay together: 1 degree and month
    key=[f"{round(f['k']['x'])}{round(f['k']['y'])}{f['k']['d'][:7]}" for f in D]; u=sorted(set(key)); np.random.default_rng(0).shuffle(u); return np.array([u.index(x)%k for x in key])
def model(lr=.05,it=150,leaf=31,l2=5,mn=200,feats=None): return HGB(learning_rate=lr,max_iter=it,max_leaf_nodes=leaf,l2_regularization=l2,min_samples_leaf=mn,max_features=.5,random_state=0)
def cv(D,wt='sqrt',cols=None,**kw):
    F=folds(D); P=[None]*len(D); cols=slice(None) if cols is None else cols
    for k in range(4):
        X,y,w=sample([d for d,f in zip(D,F) if f!=k],np.random.default_rng(k),wt=wt); m=model(**kw).fit(X[:,cols],y,sample_weight=w)
        for a in np.flatnonzero(F==k): P[a]=m.predict_proba(D[a]['X'][:,cols])[:,1]
    return P
if __name__=='__main__':
    t=time.time(); D=load('train'); print(len(D),'train fires',sum(len(f['info']) for f in D),'windows',sum(len(f['y']) for f in D),'cells',round(time.time()-t))
    P0=[f['X'][:,0] for f in D]; line('shipped physics',summary(score(D,[-p for p in P0],-1.0),(4,5)))
    for q in (.3,.5,.7): line(f'physics, cut at {q} of horizon',summary(score(D,[-p for p in P0],-q)))
    from multiprocessing.dummy import Pool
    J={'base':{},'iou weights':dict(wt='iou'),'small trees':dict(leaf=10),'slow small':dict(leaf=10,lr=.03,mn=500)}
    for nm,kw in J.items():
        P=cv(D,**kw)
        for md in (.1,.15,.2,'exp','x1.0','x1.5','x2.0','x3.0'): line(f'learned {nm} cut {md}',summary(score(D,P,md)))
        print(round(time.time()-t),'s',flush=True)
