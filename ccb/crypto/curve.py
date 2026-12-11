import hashlib
P_FIELD=2**256-2**32-977
N_ORDER=0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141
class Point:
    def __init__(s,x,y): s.x,s.y=x,y
    def __eq__(s,o): return isinstance(o,Point) and (s.x,s.y)==(o.x,o.y)
    def __hash__(s): return hash((s.x,s.y))
Point.INFINITY=Point(None,None)
G=Point(0x79BE667EF9DCBBAC55A06295CE870B07029BFCDB2DCE28D959F2815B16F81798,
        0x483ADA7726A3C4655DA4FBFC0E1108A8FD17B448A68554199C47D08FFB10D4B8)
p=P_FIELD
def is_on_curve(Q): return Q.x is not None and 0<=Q.x<p and 0<=Q.y<p and (Q.y*Q.y-Q.x**3-7)%p==0
# Jacobian coordinates; Z=0 is infinity
def _dbl(A):
    X,Y,Z=A
    if not Z or not Y: return (0,1,0)
    S=4*X*Y*Y%p; M=3*X*X%p; X3=(M*M-2*S)%p
    return X3,(M*(S-X3)-8*Y**4)%p,2*Y*Z%p
def _add(A,B):
    if not A[2]: return B
    if not B[2]: return A
    X1,Y1,Z1=A; X2,Y2,Z2=B
    U1=X1*Z2*Z2%p; U2=X2*Z1*Z1%p; S1=Y1*Z2**3%p; S2=Y2*Z1**3%p
    if U1==U2: return _dbl(A) if S1==S2 else (0,1,0)
    H=U2-U1; R=S2-S1; H2=H*H%p; H3=H*H2%p; V=U1*H2%p
    X3=(R*R-H3-2*V)%p
    return X3,(R*(V-X3)-S1*H3)%p,H*Z1*Z2%p
def _j(Q): return (0,1,0) if Q.x is None else (Q.x,Q.y,1)
def _a(J):
    if not J[2]: return Point.INFINITY
    i=pow(J[2],-1,p); return Point(J[0]*i*i%p,J[1]*i**3%p)
def point_add(A,B): return _a(_add(_j(A),_j(B)))
def point_double(A): return _a(_dbl(_j(A)))
def scalar_mult(k,Q):
    k%=N_ORDER; T=[(0,1,0),_j(Q)]
    for _ in range(14): T.append(_add(T[-1],T[1]))
    R=(0,1,0)
    for sh in range(252,-1,-4):
        for _ in range(4): R=_dbl(R)
        R=_add(R,T[(k>>sh)&15])
    return _a(R)
def point_to_hex(Q): return f"{2+(Q.y&1):02x}{Q.x:064x}"
def point_from_hex(s):
    if not isinstance(s,str) or len(s)!=66 or s[:2] not in("02","03") or s!=s.lower(): raise ValueError("bad point")
    x=int(s[2:],16); y=pow(x**3+7,(p+1)//4,p)
    if (y&1)!=int(s[1])-2: y=p-y
    Q=Point(x,y)
    if not is_on_curve(Q): raise ValueError("not on curve")
    return Q
def hash_to_point(context):
    c=0
    while True:
        x=int.from_bytes(hashlib.sha256(b"CCB-H2P"+c.to_bytes(4,"big")+context.encode()).digest(),"big")%p
        y=pow(x**3+7,(p+1)//4,p)
        if y*y%p==(x**3+7)%p: return Point(x,p-y if y&1 else y)
        c+=1
def hash_to_scalar(*parts):
    data=b"CCB-H2S"+b"".join(len(a).to_bytes(4,"big")+a for a in parts); c=0
    while True:
        v=int.from_bytes(hashlib.sha256(data+(bytes([c]) if c else b"")).digest(),"big")%N_ORDER
        if v: return v
        c+=1
