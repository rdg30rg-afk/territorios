import json,math,csv,collections,re,unicodedata,os
OUT="/Users/macm1pro16toponly/Documents/Territorios app/.claude/worktrees/integracion/docs/puntos-encuentro-2026-12/"
os.makedirs(OUT,exist_ok=True)
L0=-31.53;G0=-68.58
KX=111320*math.cos(math.radians(L0));KY=110574
def P(lng,lat): return ((lng-G0)*KX,(lat-L0)*KY)
def d(a,b): return math.hypot(a[0]-b[0],a[1]-b[1])
def segd(p,a,b):
    dx,dy=b[0]-a[0],b[1]-a[1];l=dx*dx+dy*dy
    t=0 if l==0 else max(0,min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/l))
    return d(p,(a[0]+t*dx,a[1]+t*dy))
def inpoly(p,ring):
    c=False;n=len(ring)
    for i in range(n):
        a,b=ring[i],ring[(i+1)%n]
        if (a[1]>p[1])!=(b[1]>p[1]) and p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0]: c=not c
    return c
def distpoly(p,ring):
    if inpoly(p,ring): return 0
    return min(segd(p,ring[i],ring[(i+1)%len(ring)]) for i in range(len(ring)))
def norm(s):
    s=unicodedata.normalize('NFD',(s or '').lower()); s=''.join(c for c in s if unicodedata.category(c)!='Mn')
    return re.sub(r'[^a-z0-9]+',' ',s).strip()

terr={x['id']:x for x in json.load(open('terr.json'))}
pe=json.load(open('pe.json')); manz=json.load(open('manz.json')); sal=json.load(open('sal.json'))
osm=json.load(open('osm.json'))['elements']

# geometrías
rings=collections.defaultdict(list)   # tid -> [ (manzana_id, ring) ]
for m in manz:
    g=m['geometry_geojson']
    if g: rings[m['territory_id']].append((m['id'],[P(*c) for c in g['coordinates'][0][:-1]]))
outline={}
for tid,t in terr.items():
    g=t['polygon_geojson']
    outline[tid]=[P(*c) for c in g['coordinates'][0][:-1]] if g and g.get('coordinates') else None
def dist_terr(tid,p):
    return min(distpoly(p,r) for _,r in rings[tid])
def centroid(tid):
    sx=sy=sa=0
    for _,r in rings[tid]:
        a=cx=cy=0
        for i in range(len(r)):
            x0,y0=r[i];x1,y1=r[(i+1)%len(r)];c=x0*y1-x1*y0;a+=c;cx+=(x0+x1)*c;cy+=(y0+y1)*c
        a/=2
        if a==0: continue
        sx+=cx/(6*a)*abs(a);sy+=cy/(6*a)*abs(a);sa+=abs(a)
    return (sx/sa,sy/sa)

# uso
use=collections.defaultdict(lambda:[0,None])
for s in sal:
    k=s['meeting_point_id']
    if k:
        use[k][0]+=1
        if use[k][1] is None or s['scheduled_for']>use[k][1]: use[k][1]=s['scheduled_for']

rows=[]  # dict por fila
# ---- 1/2: lo viejo (solo contra manzanas vigentes)
tnum={i:t['name'] for i,t in terr.items()}
oldnum={}
for p in pe:
    if p['tipo']=='territorial' and p['territory_id'] in terr: oldnum[p['codigo'].split('.')[0]]=p['territory_id']
items=[]  # puntos viejos con destino
for p in pe:
    if p['tipo']!='territorial' or p['territory_id'] not in terr: continue
    tid=p['territory_id'];u=use[p['id']]
    it=dict(p=p,own=tid,uses=u[0],last=(u[1] or '')[:10],stayed=False,final=None)
    if p['lat'] is None: it['kind']='nocoord'
    else:
        xy=P(p['lng'],p['lat']);it['xy']=xy
        dd=dist_terr(tid,xy)
        if dd<=150: it.update(kind='ok',final=tid,stayed=True,dist=dd)
        else:
            best=min((dist_terr(i,xy),i) for i in terr if i!=tid)
            if best[0]<=150: it.update(kind='ok',final=best[1],dist=best[0])
            else: it.update(kind='far',near=best)
    items.append(it)
# juntar dentro de cada territorio final (<=30 m)
by=collections.defaultdict(list)
for it in items:
    if it['kind']=='ok': by[it['final']].append(it)
groups=[]
for tid,lst in by.items():
    lst.sort(key=lambda i:(not i['stayed'],i['p']['orden'] or 0))
    gs=[]
    for it in lst:
        for g in gs:
            if d(it['xy'],g[0]['xy'])<=30: g.append(it);break
        else: gs.append([it])
    for g in gs: groups.append((tid,g))
merged_count=sum(len(g)-1 for _,g in groups)
rows=[]
for tid,g in groups:
    h=max(g,key=lambda i:(i['uses'],i['stayed']))   # la fila que queda: la de mas usos
    n=tnum[tid];keeper_stays=(h['own']==tid);h['stayed']=keeper_stays
    uses=sum(i['uses'] for i in g);last=max([i['last'] for i in g if i['last']] or [''])
    olds=', '.join(i['p']['codigo'] for i in g)
    if keeper_stays:
        mot=('Cae dentro de las manzanas de hoy' if h['dist']==0 else f"Cae a {h['dist']:.0f} m de las manzanas de hoy")+f". Era el {h['p']['codigo']}."
    else:
        mot=f"Punto viejo {h['p']['codigo']}, antes en el territorio {tnum[h['own']]}. Se pasó al {n} porque hoy queda a {h['dist']:.0f} m de este territorio."
    if len(g)>1: mot+=' Es la misma esquina que otros puntos viejos (30 m o menos): códigos viejos '+olds+'.'
    rows.append(dict(territorio=n,codigo='',nombre=h['p']['nombre'],lat=h['p']['lat'],lng=h['p']['lng'],origen='reutilizado',
        veces_usado=uses,ultima_vez=last,parada_cercana_m='',calle_importante='',_old=olds,_stayed=keeper_stays,_tid=tid,motivo=mot,_keeper=h,_abs=[i for i in g if i is not h]))
for it in items:
    p=it['p']
    if it['kind']=='nocoord':
        rows.append(dict(territorio=tnum[it['own']],codigo='',nombre=p['nombre'],lat=None,lng=None,origen='revisar',veces_usado=it['uses'],ultima_vez=it['last'],parada_cercana_m='',calle_importante='',_old=p['codigo'],_tid=it['own'],motivo=f"Punto viejo {p['codigo']} sin coordenadas: hay que marcarlo en el mapa."))
    elif it['kind']=='far':
        dd,i=it['near']
        rows.append(dict(territorio=tnum[it['own']],codigo='',nombre=p['nombre'],lat=p['lat'],lng=p['lng'],origen='revisar',veces_usado=it['uses'],ultima_vez=it['last'],parada_cercana_m='',calle_importante='',_old=p['codigo'],_tid=it['own'],
          motivo=f"Punto viejo {p['codigo']}. No queda cerca de ningún territorio de hoy (el más cercano es el {tnum[i]}, a {dd:.0f} m)."))
# salidas sin enlazar
orph=collections.defaultdict(lambda:[0,''])
for s in sal:
    c=(s['territorio_codigo'] or '').strip().replace(',','.')
    if not s['meeting_point_id'] and re.fullmatch(r'\d+(\.\d+)?',c):
        k=(c.split('.')[0],s['meeting_point_name']);orph[k][0]+=1;orph[k][1]=max(orph[k][1],s['scheduled_for'])
for (num,name),(cnt,last) in orph.items():
    tid=oldnum.get(num)
    hit=[r for r in rows if r['origen']=='reutilizado' and norm(r['nombre'])==norm(name) and any(c.strip().startswith(num+'.') for c in r['_old'].split(','))]
    if not hit: hit=[r for r in rows if r['origen']=='reutilizado' and norm(r['nombre'])==norm(name)]
    if hit:
        hit[0]['veces_usado']+=cnt;hit[0]['ultima_vez']=max(hit[0]['ultima_vez'],last[:10]);continue
    rows.append(dict(territorio=tnum[tid] if tid else f'(viejo {num})',codigo='',nombre=name,lat=None,lng=None,origen='revisar',veces_usado=cnt,ultima_vez=last[:10],
        parada_cercana_m='',calle_importante='',_old='',_tid=tid,motivo=f'Aparece en salidas sin enlazar a ningún punto (código viejo {num}); no está en la lista de puntos.'))

# ---- OSM
stops=[];roads=collections.defaultdict(list)  # name -> list of (segments, highway)
for e in osm:
    t=e.get('tags',{})
    if e['type']=='node': stops.append(P(e['lon'],e['lat']))
    elif e['type']=='way' and t.get('name') and 'geometry' in e:
        pts=[P(q['lon'],q['lat']) for q in e['geometry']]
        roads[t['name']].append((pts,t['highway']))
IMP={'primary','secondary','tertiary','trunk','primary_link','secondary_link','tertiary_link','trunk_link'}
def near_names(p,R=35):
    res={}
    for nm,ws in roads.items():
        best=None
        for pts,hw in ws:
            dd=min(segd(p,pts[i],pts[i+1]) for i in range(len(pts)-1)) if len(pts)>1 else d(p,pts[0])
            if best is None or dd<best[0]: best=(dd,hw)
        if best and best[0]<=R: res[nm]=best
    return res
def nearest_stop(p):
    return min((d(p,s) for s in stops),default=9999)

def candidates(tid):
    vs=[]
    for mid,r in rings[tid]:
        n=len(r)
        for i in range(n):
            a,b,c=r[i-1],r[i],r[(i+1)%n]
            a1=math.atan2(b[1]-a[1],b[0]-a[0]);a2=math.atan2(c[1]-b[1],c[0]-b[0])
            turn=abs((math.degrees(a2-a1)+180)%360-180)
            if turn>=30: vs.append((b,mid))
    cl=[]
    for b,mid in vs:
        for c in cl:
            if d(b,c['p'])<=22: c['v'].append(b);c['m'].add(mid);c['p']=(sum(x[0] for x in c['v'])/len(c['v']),sum(x[1] for x in c['v'])/len(c['v']));break
        else: cl.append({'p':b,'v':[b],'m':{mid}})
    return cl
def extent(tid):
    pts=[q for _,r in rings[tid] for q in r]
    return max(d(a,b) for a in pts for b in pts)
def score(tid,c,cen):
    p=c['p'];nn=near_names(p);ns=sorted(nn.items(),key=lambda kv:kv[1][0])[:2]
    bs=nearest_stop(p);imp=any(hw in IMP for _,(dd,hw) in ns)
    key=(0 if len(ns)==2 else 1, min(int(bs//50),4), 0 if imp else 1, d(p,cen))
    return key,ns,bs,imp
def tolatlng(p): return (p[1]/KY+L0,p[0]/KX+G0)

for r in rows:
    if r['origen']=='reutilizado':
        p=P(r['lng'],r['lat']);r['parada_cercana_m']=round(nearest_stop(p));nn=near_names(p)
        r['calle_importante']='si' if any(hw in IMP for _,hw in nn.values()) else 'no'
# codigos de los reutilizados: primero los que se quedan (orden), luego los pasados (mas usados primero)
nxt={}
for tid,t in terr.items():
    rr=[r for r in rows if r['origen']=='reutilizado' and r['_tid']==tid]
    st=sorted([r for r in rr if r['_stayed']],key=lambda r:r['_keeper']['p']['orden'] or 0);mv=sorted([r for r in rr if not r['_stayed']],key=lambda r:-r['veces_usado'])
    k=0
    for r in st+mv: k+=1;r['codigo']=f"{t['name']}.{k}"
    nxt[tid]=k
new_terr=[];long2=0
for tid,t in sorted(terr.items(),key=lambda kv:int(kv[1]['name'])):
    n=t['name']
    if nxt[tid]>0: continue
    cen=centroid(tid);cs=candidates(tid)
    sc=sorted(((score(tid,c,cen),c) for c in cs),key=lambda x:x[0][0])
    ex=extent(tid);picks=[sc[0]]
    if ex>600:
        far=[x for x in sc if d(x[1]['p'],sc[0][1]['p'])>=ex*0.5]
        if far: picks.append(far[0]);long2+=1
    new_terr.append(n);k=0
    for (key,ns,bs,imp),c in picks:
        k+=1;lat,lng=tolatlng(c['p']);names=[x for x,_ in ns]
        if len(names)==2: nombre=f'{names[0]} y {names[1]}';mot='Esquina elegida por script: '
        else: nombre='';mot=('Solo se halló la calle '+names[0] if names else 'No se halló ninguna calle con nombre')+' junto a la esquina; falta el nombre. '
        mot+=(f'a {bs:.0f} m de una parada' if bs<9999 else 'sin parada cerca')+(', sobre calle importante' if imp else ', calle común')+(f'; territorio largo ({ex:.0f} m), por eso hay 2 puntos' if len(picks)>1 else '')+'.'
        rows.append(dict(territorio=n,codigo=f'{n}.{k}',nombre=nombre,lat=lat,lng=lng,origen='nuevo' if len(names)==2 else 'revisar',veces_usado=0,ultima_vez='',
            parada_cercana_m=round(bs) if bs<9999 else '',calle_importante='si' if imp else 'no',_old='',_tid=tid,motivo=mot))
# control
tid_of={t['name']:i for i,t in terr.items()}
fail=[]
for r in rows:
    if r['lat'] is not None:
        r['_dist']=dist_terr(tid_of[r['territorio']],P(r['lng'],r['lat']))
        if r['origen'] in('reutilizado','nuevo') and r['_dist']>150: fail.append((r['codigo'],r['_dist']))
print('C2 fuera de 150 m:',fail)
ok=collections.defaultdict(int)
for r in rows:
    if r['origen'] in('reutilizado','nuevo'): ok[r['territorio']]+=1
print('C1 territorios sin reutilizado/nuevo:',[t['name'] for t in terr.values() if not ok[t['name']]])
cc=collections.Counter(r['codigo'] for r in rows if r['codigo']);print('C3 codigos repetidos:',[c for c,v in cc.items() if v>1])
rows.sort(key=lambda r:(int(r['territorio']) if r['territorio'].isdigit() else 999,r['codigo']))
cols=['territorio','codigo','nombre','lat','lng','origen','veces_usado','ultima_vez','parada_cercana_m','calle_importante','motivo']
with open(OUT+'propuesta.csv','w',newline='',encoding='utf-8') as f:
    w=csv.DictWriter(f,cols,extrasaction='ignore');w.writeheader()
    for r in rows:
        r=dict(r)
        for k in('lat','lng'):
            if r[k] is not None: r[k]=f'{r[k]:.6f}'
            else: r[k]=''
        w.writerow(r)
json.dump(rows,open('rows.json','w'),default=str)
c=collections.Counter(r['origen'] for r in rows);print(c)

print('se quedan',sum(1 for r in rows if r['origen']=='reutilizado' and r['_stayed']),'pasados',sum(1 for r in rows if r['origen']=='reutilizado' and not r['_stayed']),'juntados',merged_count)
print('territorios nuevos',new_terr,'puntos nuevos',c['nuevo'],'long2',long2)
print('terr con reutilizado',sum(1 for t in terr.values() if nxt[tid_of[t['name']]]>0) )
for r in sorted([r for r in rows if r['origen']=='reutilizado' and not r['_stayed']],key=lambda r:-r['veces_usado'])[:8]: print(r['_old'],'->',r['codigo'],r['veces_usado'],r['nombre'][:40])
print('revisar:',[(r['territorio'],r['motivo'][:70]) for r in rows if r['origen']=='revisar'])

plan=[]
def est(p): return dict(codigo_viejo=p['codigo'],orden_viejo=p['orden'],territory_viejo=p['territory_id'])
for r in rows:
    if r['origen']=='reutilizado':
        k=r['_keeper'];p=k['p'];tid=r['_tid']
        plan.append(dict(accion='queda' if k['own']==tid else 'pasa',id=p['id'],territory_id=tid,codigo=r['codigo'],orden=int(r['codigo'].split('.')[1]),**est(p)))
        for a in r['_abs']:
            plan.append(dict(accion='une',id=a['p']['id'],unido_a_codigo=r['codigo'],unido_a_id=p['id'],**est(a['p'])))
    elif r['origen']=='nuevo':
        plan.append(dict(accion='nuevo',territory_id=r['_tid'],codigo=r['codigo'],orden=int(r['codigo'].split('.')[1]),nombre=r['nombre'],lat=round(r['lat'],6),lng=round(r['lng'],6)))
    elif r['origen']=='revisar' and r.get('_old'):
        it=[i for i in items if i['p']['codigo']==r['_old']][0]
        plan.append(dict(accion='revisar',id=it['p']['id'],motivo=r['motivo'],**est(it['p'])))
json.dump(plan,open('/Users/macm1pro16toponly/Documents/Territorios app/.claude/worktrees/integracion/scripts/puntos-encuentro/plan-de-carga.json','w'),indent=1,ensure_ascii=False)
print(collections.Counter(x['accion'] for x in plan))
