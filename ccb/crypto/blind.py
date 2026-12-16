import secrets,hashlib,math
def _prime(bits):
    while True:
        n=secrets.randbits(bits)|(3<<(bits-2))|1
        if any(n%q==0 for q in (3,5,7,11,13,17,19,23,29,31,37)): continue
        d,r=n-1,0
        while d%2==0: d//=2; r+=1
        for _ in range(40):
            x=pow(secrets.randbelow(n-3)+2,d,n)
            if x in(1,n-1): continue
            for _ in range(r-1):
                x=x*x%n
                if x==n-1: break
            else: break
        else: return n
def desk_keygen(bits=2048):
    e=65537
    while True:
        a,b=_prime(bits//2),_prime(bits//2); phi=(a-1)*(b-1)
        if a!=b and math.gcd(e,phi)==1: return {"n":a*b,"e":e},{"n":a*b,"d":pow(e,-1,phi)}
def _fdh(token,n):
    size=(n.bit_length()+7)//8+16
    return int.from_bytes(hashlib.shake_256(b"CCB-FDH"+token).digest(size),"big")%n
def blind(token,pub):
    n=pub["n"]
    while True:
        r=secrets.randbelow(n-2)+2
        if math.gcd(r,n)==1: return _fdh(token,n)*pow(r,pub["e"],n)%n,r
def sign_blinded(m,priv): return pow(m,priv["d"],priv["n"])
def unblind(sig,r,pub): return sig*pow(r,-1,pub["n"])%pub["n"]
def verify_token(token,sig,pub): return 0<sig<pub["n"] and pow(sig,pub["e"],pub["n"])==_fdh(token,pub["n"])
