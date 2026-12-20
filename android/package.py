"""Build the fixed, minimal Custom Tabs launcher. Run from the project root."""
import os,struct,hashlib,zlib,io,zipfile,sys,datetime
from pathlib import Path
from cryptography import x509
from cryptography.hazmat.primitives import hashes,serialization as ser
from cryptography.hazmat.primitives.asymmetric import rsa,padding
from cryptography.x509.oid import NameOID
def pack(fmt,*args):return struct.pack('<'+fmt,*args)
def I(*n):return pack('I'*len(n),*n)
def H(*n):return pack('H'*len(n),*n)
def Q(n):return pack('Q',n)
def pad(x):return x+b'\0'*(-len(x)%4)
def leb(n):return bytes([n]) if n<128 else bytes([(n&127)|128])+leb(n>>7)
def chunk(t,head,body):return H(t,len(head)+8)+I(8+len(head)+len(body))+head+body
def pool(strings):
 offsets=[];data=b''
 for s in strings:
  offsets.append(len(data));data+=H(len(s))+s.encode('utf-16le')+H(0)
 return chunk(1,I(len(strings),0,0,28+4*len(strings),0),I(*offsets)+pad(data))
pkg='in.kanish.rubaru';ns='http://schemas.android.com/apk/res/android'
NA=0xffffffff
def manifest():
 ids={'label':0x1010001,'icon':0x1010002,'name':0x1010003,'exported':0x1010010,'minSdkVersion':0x101020c,'versionCode':0x101021b,'versionName':0x101021c,'targetSdkVersion':0x1010270,'allowBackup':0x1010280}
 strings=list(ids)
 def idx(x):
  if x not in strings:strings.append(x)
  return strings.index(x)
 def node(t,b):return chunk(t,I(1,NA),b)
 def tag(name,attrs={},body=b''):
  a=b''
  for k,v in sorted(attrs.items(),key=lambda p:ids.get(p[0],0)):
   if isinstance(v,str):typ=3;d=raw=idx(v)
   else:typ,d=v;raw=NA
   a+=I(idx(ns) if k in ids else NA,idx(k),raw,8+(typ<<24),d)
  nameid=I(NA,idx(name))
  return node(0x102,nameid+H(20,20,len(attrs),0,0,0)+a)+body+node(0x103,nameid)
 nsinfo=I(idx('android'),idx(ns))
 intent=tag('intent-filter',{},tag('action',{'name':'android.intent.action.MAIN'})+tag('category',{'name':'android.intent.category.LAUNCHER'}))
 act=tag('activity',{'name':pkg+'.MainActivity','exported':(18,NA)},intent)
 app=tag('application',{'label':'Rubaru','icon':(1,0x7f010000),'allowBackup':(18,0)},act)
 sdk=tag('uses-sdk',{'minSdkVersion':(16,24),'targetSdkVersion':(16,35)})
 root=tag('manifest',{'package':pkg,'versionCode':(16,1),'versionName':'1.0'},sdk+app)
 return chunk(3,b'',pool(strings)+chunk(0x180,b'',I(*ids.values()))+node(0x100,nsinfo)+root+node(0x101,nsinfo))
def resources():
 tp=pool(['drawable']);keys=pool(['icon'])
 spec=chunk(0x202,I(1,1),I(0x40000000))
 config=I(64)+bytes(60)
 typ=chunk(0x201,I(1,1,88)+config,I(0)+H(8,0)+I(0,0x03000008,0))
 header=I(127)+pkg.encode('utf-16le').ljust(256,b'\0')+I(288,1,288+len(tp),1,0)
 return chunk(2,I(1),pool(['res/drawable/icon.png'])+chunk(0x200,header,tp+keys+spec+typ))
def dex():
 A='Landroid/app/Activity;';M='Lin/kanish/rubaru/MainActivity;';B='Landroid/os/Bundle;';U='Landroid/net/Uri;';S='Ljava/lang/String;';T='Landroid/content/Intent;';F='Landroid/os/IBinder;';V='V'
 init='<init>';create='onCreate';url='https://kanish.in/rubaru/';action='android.intent.action.VIEW';session='android.support.customtabs.extra.SESSION'
 methods=[(A,init,V,()),(A,create,V,(B,)),(A,'startActivity',V,(T,)),(A,'finish',V,()),(M,init,V,()),(M,create,V,(B,)),(B,init,V,()),(B,'putBinder',V,(S,F)),(U,'parse',U,(S,)),(T,init,V,(S,U)),(T,'putExtras',T,(B,))]
 types=sorted([A,B,F,M,S,T,U,V]);ti=types.index
 short=lambda r,a:('V' if r==V else 'L')+'L'*len(a)
 protos=sorted({(r,a) for _,_,r,a in methods},key=lambda p:(ti(p[0]),list(map(ti,p[1]))))
 strings=sorted(set(types+[url,action,session]+[x[1] for x in methods]+[short(*p) for p in protos]));si=strings.index
 methods.sort(key=lambda x:(ti(x[0]),si(x[1]),protos.index(x[2:])))
 def mi(cls,name):return next(i for i,m in enumerate(methods) if m[:2]==(cls,name))
 def invoke(op,cls,name,*regs):return H(op+len(regs)*4096,mi(cls,name),sum(v<<(4*i) for i,v in enumerate(regs)))
 def call(cls,name,*regs):return invoke(0x6e,cls,name,*regs)
 def const(reg,s):return H(0x1a+256*reg,si(s))
 def code(regs,ins,outs,body):return H(regs,ins,outs,0)+I(0,len(body)//2)+body
 ctor=code(1,1,1,invoke(0x70,A,init,0)+H(14))
 body=invoke(0x6f,A,create,4,5)+const(0,url)+invoke(0x71,U,'parse',0)+H(12)
 body+=const(1,action)+H(0x222,ti(T))+invoke(0x70,T,init,2,1,0)
 body+=H(0x322,ti(B))+invoke(0x70,B,init,3)+const(1,session)+H(0x12)+call(B,'putBinder',3,1,0)+call(T,'putExtras',2,3)+call(A,'startActivity',4,2)+call(A,'finish',4)+H(14)
 on=code(6,2,3,body)
 so=112;to=so+4*len(strings);po=to+4*len(types);mo=po+12*len(protos);co=mo+8*len(methods);start=co+32
 out=b'';mapping=[(0,1,0),(1,len(strings),so),(2,len(types),to),(3,len(protos),po),(5,len(methods),mo),(6,1,co)]
 def pos():return start+len(out)
 offsets=[];mapping.append((0x2002,len(strings),pos()))
 for s in strings:offsets.append(pos());out+=leb(len(s))+s.encode()+b'\0'
 out=pad(out);params={}
 for _,a in protos:
  if a and a not in params:
   params[a]=pos();out+=pad(I(len(a))+H(*map(ti,a)))
 mapping.append((0x1001,len(params),min(params.values())))
 ctorOff=pos();mapping.append((0x2001,2,pos()));out+=pad(ctor);onOff=pos();out+=pad(on)
 cd=pos();mapping.append((0x2000,1,cd))
 out+=b'\0\0\1\1'+leb(mi(M,init))+leb(0x10001)+leb(ctorOff)+leb(mi(M,create))+leb(4)+leb(onOff)
 out=pad(out);mapoff=pos();mapping.append((0x1000,1,mapoff));out+=I(len(mapping))+b''.join(H(t,0)+I(n,o) for t,n,o in mapping)
 ids=I(*offsets)+I(*map(si,types))+b''.join(I(si(short(r,a)),ti(r),params.get(a,0)) for r,a in protos)
 ids+=b''.join(H(ti(c),protos.index((r,a)))+I(si(n)) for c,n,r,a in methods)+I(ti(M),17,ti(A),0,NA,0,cd,0)
 data=I(pos(),112,0x12345678,0,0,mapoff,len(strings),so,len(types),to,len(protos),po,0,0,len(methods),mo,1,co,len(out),start)+ids+out
 assert len(data)+32==pos()
 signed=hashlib.sha1(data).digest()+data
 return b'dex\n035\0'+I(zlib.adler32(signed))+signed
def lp(x):return I(len(x))+x
def digest(*chunks):
 pieces=[part[i:i+1048576] for part in chunks for i in range(0,len(part),1048576)]
 return hashlib.sha256(b'\x5a'+I(len(pieces))+b''.join(hashlib.sha256(b'\xa5'+lp(x)).digest() for x in pieces)).digest()
def build():
 keydir=Path(sys.argv[1]);keydir.mkdir(mode=0o700,parents=True,exist_ok=True)
 private=keydir/'signing.pem';cert=keydir/'certificate.der'
 if not private.exists():
  key=rsa.generate_private_key(public_exponent=65537,key_size=3072)
  now=datetime.datetime.now(datetime.timezone.utc)
  name=x509.Name([x509.NameAttribute(NameOID.COMMON_NAME,'Rubaru Android')])
  der=x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key()).serial_number(x509.random_serial_number()).not_valid_before(now-datetime.timedelta(days=2)).not_valid_after(now+datetime.timedelta(days=10950)).sign(key,hashes.SHA256()).public_bytes(ser.Encoding.DER)
  private.write_bytes(key.private_bytes(ser.Encoding.PEM,ser.PrivateFormat.PKCS8,ser.NoEncryption()));private.chmod(0o600);cert.write_bytes(der)
 key=ser.load_pem_private_key(private.read_bytes(),None);der=cert.read_bytes()
 pub=key.public_key().public_bytes(ser.Encoding.DER,ser.PublicFormat.SubjectPublicKeyInfo)
 buf=io.BytesIO()
 with zipfile.ZipFile(buf,'w') as z:
  for name,data in [('AndroidManifest.xml',manifest()),('resources.arsc',resources()),('classes.dex',dex()),('res/drawable/icon.png',Path('public/icon192.png').read_bytes())]:
   f=zipfile.ZipInfo(name,(2026,1,1,0,0,0));n=(-(buf.tell()+30+len(name)))%4
   if n:f.extra=H(0xaaaa,n)+bytes(n)
   z.writestr(f,data)
 raw=buf.getvalue();off=struct.unpack_from('<I',raw,len(raw)-6)[0];a,b,c=raw[:off],raw[off:-22],raw[-22:]
 signed=lp(lp(I(0x0103)+lp(digest(a,b,c))))+lp(lp(der))+lp(b'')
 sig=key.sign(signed,padding.PKCS1v15(),hashes.SHA256())
 signer=lp(signed)+lp(lp(I(0x0103)+lp(sig)))+lp(pub)
 item=I(0x7109871a)+lp(lp(signer))
 size=Q(len(item)+32);block=size+Q(len(item))+item+size+b'APK Sig Block 42'
 target=Path(sys.argv[2]);target.write_bytes(a+block+b+c[:16]+I(off+len(block))+c[20:])
 print('Signed',target,target.stat().st_size)
if __name__=='__main__':build()
