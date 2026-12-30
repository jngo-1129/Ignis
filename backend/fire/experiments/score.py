"""Train the frozen recipe on 2018-2023, score once on 2024-2026."""
import sys,time,pickle; import numpy as np
from train import *
def balanced(D,rng,per=1000,wt=None):
    """every window counts once, half on ground that burned: learns where, not how much"""
    X,Y,W=[],[],[]
    for f in D:
        for j in range(len(f['info'])):
            ix=np.flatnonzero(f['w']==j); y=f['y'][ix]
            if y.sum()<20: continue
            s=ix if len(ix)<=per else rng.choice(ix,per,False); y=f['y'][s]
            if not 0<y.sum()<len(y): continue
            X.append(f['X'][s]);Y.append(y);W.append(np.where(y,.5/y.sum(),.5/(~y).sum())*len(y))
    return np.concatenate(X),np.concatenate(Y),np.concatenate(W)
t=time.time()
tr=load('train'); X,y,w=balanced(tr,np.random.default_rng(0)); m=model(leaf=12,mn=300,it=200).fit(X,y,sample_weight=w); del tr
pickle.dump(m,open(O/'learned.pkl','wb')); print('trained',len(y),round(time.time()-t),flush=True)
D=load('test'); P=[m.predict_proba(f['X'])[:,1] for f in D]; R=score(D,P,.5); np.save(O/'test_rows.npy',R)
line('current model',summary(R,(4,5))); line('learned',summary(R))
big=R[:,1]>=5; iou=lambda p,h:h/(R[:,1]+p-h); A,B=iou(R[:,2],R[:,3]),iou(R[:,4],R[:,5])
fs=np.unique(R[big,0]); d=np.array([(A-B)[big&(R[:,0]==f)].mean() for f in fs]); rc=np.array([((R[:,3]-R[:,5])/np.maximum(R[:,1],1e-9))[big&(R[:,0]==f)].mean() for f in fs])
key=np.array([f"{round(D[int(f)]['k']['x'])}{round(D[int(f)]['k']['y'])}{D[int(f)]['k']['d'][:7]}" for f in fs]); u=np.unique(key); r=np.random.default_rng(0)
def ci(v):
    g=[v[key==k] for k in u]; b=[np.concatenate([g[i] for i in r.integers(0,len(g),len(g))]).mean() for _ in range(4000)]; return f'{v.mean():+.3f} [{np.percentile(b,2.5):+.3f}, {np.percentile(b,97.5):+.3f}]'
print('IoU gain',ci(d),'| caught change',ci(rc),'| fires won',int((d>0).sum()),'/',len(fs),'| windows won',int((A>B)[big].sum()),'/',int(big.sum()),'| clusters',len(u))
yr=np.array([D[int(f)]['k']['d'][:4] for f in fs])
for q in np.unique(yr): print(q,(yr==q).sum(),'fires gain %.3f'%d[yr==q].mean())
print(round(time.time()-t),'s')
