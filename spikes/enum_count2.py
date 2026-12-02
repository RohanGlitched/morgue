import sys, json, urllib.parse
exec(open('spike_pro.py',encoding='utf8').read().split("if __name__")[0])
q=urllib.parse.urlencode
def run(dex,hmin,lo=720,hi=744,maxpg=12):
    tot=0; rows=[]
    for pg in range(1,maxpg+1):
        b=get("/onchain/pools/megafilter?"+q(dict(networks="solana",dexes=dex,sort="pool_created_at_desc",pool_created_hour_min=lo,pool_created_hour_max=hi,holder_count_min=hmin,page=pg)),f"mfh_{dex}_{lo}_{hmin}_p{pg}.json")
        d=b.get('data') or []
        rows+=d; tot+=len(d)
        if len(d)<20: break
    res=sorted(float(x['attributes'].get('reserve_in_usd') or 0) for x in rows)
    print(dex,lo,'holders>=',hmin,'pools',tot,'reserve<1k',sum(r<1000 for r in res),'names',[x['attributes']['name'] for x in rows[:6]])
for dex in ['pumpswap','meteora-damm-v2']:
    for h in [100,500]:
        run(dex,h)
run('pumpswap',500,lo=24*150,hi=24*151)
run('meteora-damm-v2',500,lo=24*150,hi=24*151)
print('calls',calls[0])
