import sys, json, urllib.parse
sys.argv=['x','none']
exec(open('spike_pro.py',encoding='utf8').read().split("if __name__")[0])
q=urllib.parse.urlencode
def n(dex,pg,lo=720,hi=744):
    b=get("/onchain/pools/megafilter?"+q(dict(networks="solana",dexes=dex,sort="pool_created_at_desc",pool_created_hour_min=lo,pool_created_hour_max=hi,page=pg)),f"mf_{dex}_{lo}_all_p{pg}.json")
    d=b.get('data') or []
    return len(d), (d[-1]['attributes']['pool_created_at'] if d else None)
for pg in [6,7,8,9]: print('pumpswap',pg,n('pumpswap',pg))
for pg in [50,100,200,400]: print('damm',pg,n('meteora-damm-v2',pg))
print('calls',calls[0])
