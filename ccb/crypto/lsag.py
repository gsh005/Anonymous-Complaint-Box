import secrets,hashlib
from .curve import *
def _rand(): return secrets.randbelow(N_ORDER-1)+1
def keygen():
    x=_rand(); return x,scalar_mult(x,G)
def key_image(x,context): return scalar_mult(x,hash_to_point(context))
def ring_hash(ring,ring_id="college"):
    return hashlib.sha256(b"CCB-RING"+ring_id.encode()+b"".join(sorted(bytes.fromhex(point_to_hex(P)) for P in ring))).hexdigest()
def _step(head,msg,s,c,P,Bs,Is):
    pts=[point_add(scalar_mult(s,G),scalar_mult(c,P))]+[point_add(scalar_mult(s,B),scalar_mult(c,I)) for B,I in zip(Bs,Is)]
    return _H(head,msg,pts)
def _H(head,msg,pts): return hash_to_scalar(*head,msg,*[point_to_hex(Q).encode() if Q.x is not None else b"inf" for Q in pts])
def sign(message,ring,signer_index,x,contexts,ring_id="college"):
    n,pi=len(ring),signer_index
    if scalar_mult(x,G)!=ring[pi]: raise ValueError("key is not at signer_index")
    Bs=[hash_to_point(c) for c in contexts]; Is=[scalar_mult(x,B) for B in Bs]
    rh=ring_hash(ring,ring_id); head=[rh.encode()]+[point_to_hex(I).encode() for I in Is]
    a=_rand(); c=[0]*n; s=[0]*n
    c[(pi+1)%n]=_H(head,message,[scalar_mult(a,G)]+[scalar_mult(a,B) for B in Bs])
    for k in range(1,n):
        i=(pi+k)%n; s[i]=_rand()
        c[(i+1)%n]=_step(head,message,s[i],c[i],ring[i],Bs,Is)
    s[pi]=(a-c[pi]*x)%N_ORDER
    return {"ring_id":ring_id,"ring_hash":rh,"c0":f"{c[0]:064x}","s":[f"{v:064x}" for v in s],
            "key_images":{k:point_to_hex(I) for k,I in zip(contexts,Is)}}
def verify(message,ring,signature,contexts):
    try:
        if len(signature["s"])!=len(ring): return False
        Bs=[hash_to_point(c) for c in contexts]; Is=[point_from_hex(signature["key_images"][c]) for c in contexts]
        head=[ring_hash(ring,signature["ring_id"]).encode()]+[point_to_hex(I).encode() for I in Is]
        c=c0=int(signature["c0"],16)
        for P,s in zip(ring,signature["s"]): c=_step(head,message,int(s,16),c,P,Bs,Is)
        return c==c0
    except (KeyError,ValueError,TypeError): return False
