import sys,struct,io,zlib,hashlib,zipfile
from cryptography import x509
from cryptography.hazmat.primitives.asymmetric import padding
from cryptography.hazmat.primitives import hashes,serialization as ser
from pathlib import Path
b=Path(sys.argv[1]).read_bytes()
def u(x,i):return struct.unpack_from('<I',x,i)[0]
def lp(x):
 n=u(x,0);assert len(x)>=4+n
 return x[4:4+n],x[4+n:]
def one(x):
 y,z=lp(x);assert not z;return y
end=b.rfind(b'PK\5\6');cd=u(b,end+16)
assert b[cd-16:cd]==b'APK Sig Block 42'
size=struct.unpack_from('<Q',b,cd-24)[0];off=cd-size-8
assert struct.unpack_from('<Q',b,off)[0]==size
assert u(b,off+16)==0x7109871a
signed,rest=lp(one(one(b[off+20:cd-24])))
sigs,pub=lp(rest);pub=one(pub)
digests,extra=lp(signed);certs,attrs=lp(extra)
assert one(attrs)==b''
cert=x509.load_der_x509_certificate(one(certs))
assert pub==cert.public_key().public_bytes(ser.Encoding.DER,ser.PublicFormat.SubjectPublicKeyInfo)
assert u(one(sigs),0)==u(one(digests),0)==0x103
cert.public_key().verify(one(one(sigs)[4:]),signed,padding.PKCS1v15(),hashes.SHA256())
parts=[b[:off],b[cd:end],b[end:end+16]+struct.pack('<I',off)+b[end+20:]]
assert max(map(len,parts))<1048576
d=hashlib.sha256(b'\x5a\x03\0\0\0'+b''.join(hashlib.sha256(b'\xa5'+struct.pack('<I',len(x))+x).digest() for x in parts)).digest()
assert one(one(digests)[4:])==d
with zipfile.ZipFile(io.BytesIO(b)) as z:
 assert z.testzip()==None
 for f in z.infolist():
  assert (f.header_offset+30+len(f.filename)+len(f.extra))%4==0
 dex=z.read('classes.dex')
 assert dex[:8]==b'dex\n035\0' and len(dex)==u(dex,32) and u(dex,8)==zlib.adler32(dex[12:])
 assert dex[12:32]==hashlib.sha1(dex[32:]).digest()
 assert b'https://kanish.in/rubaru/' in dex
 for file,offset in [('AndroidManifest.xml',8),('resources.arsc',12)]:
  data=z.read(file);assert u(data,4)==len(data)
  while offset<len(data):
   n=u(data,offset+4);assert n>=8;offset+=n
  assert offset==len(data)
print('Verified Android v2 signature, content digests, alignment, manifest, resource chunks and DEX checksums.')
