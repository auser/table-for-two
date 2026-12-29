"""Public directory and menu reader. Never accept a URL or a dietary request."""
import functools
import hashlib
import gzip
import io
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import http.client
import ipaddress
import json
import re
import socket
import ssl
import threading
import time
from http.server import BaseHTTPRequestHandler
from urllib.parse import parse_qs, urlencode, urljoin, urlsplit

from tools import refresh, menu_sources as sources, webmenu
from concurrent.futures import ThreadPoolExecutor

ORIGIN = 'https://auser.github.io'
SERVERS = ['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter']
MENU_KEYS = ['website:menu','menu:website','menu','website','contact:website']
mutex = threading.Lock()


def get(url,limit=2_000_000,timeout=6):
    """Resolve once, connect only to a public IP and verify TLS for the DNS name."""
    u=refresh.valid(url)
    ips={r[4][0] for r in socket.getaddrinfo(u.hostname,443,socket.AF_INET,socket.SOCK_STREAM)}
    if not ips or not all(ipaddress.ip_address(x).is_global and not ipaddress.ip_address(x).is_multicast for x in ips):
        raise ValueError('invalid host')
    conn=http.client.HTTPSConnection(u.hostname,timeout=timeout,context=ssl.create_default_context())
    try:
        ip=sorted(ips)[0]
        conn._create_connection=lambda addr,*args,**kwargs:socket.create_connection((ip,443),timeout)
        conn.request('GET',(u.path or '/')+('?'+u.query if u.query else ''),headers={'User-Agent':refresh.UA})
        res=conn.getresponse()
        body=res.read(limit+1)
        if len(body)<=limit and body.startswith(b'\x1f\x8b'):
            try:
                with gzip.GzipFile(fileobj=io.BytesIO(body)) as compressed:
                    body=compressed.read(limit+1)
            except (OSError,EOFError) as exc:
                raise ValueError('invalid compression') from exc
        if len(body)>limit:
            raise ValueError('large response')
        return res.status,urljoin(url,res.getheader('location','')),res.getheader('content-type',''),body
    finally:
        conn.close()


@functools.lru_cache(maxsize=20)
def nearby(lat,lng,km,period):
    query=('[out:json][timeout:14];nwr(around:'+str(km*1000)+','+str(lat)+','+str(lng)+')'
           '["amenity"~"^(restaurant|fast_food|cafe)$"]["name"]'
           '[~"^(website|contact:website|website:menu|menu:website|menu)$"~"^https?://"];out tags center 2000;')
    for server in SERVERS:
        try:
            code,_,_,body=get(server+'?'+urlencode({'data':query}),9_000_000,16)
            if code!=200:
                continue
            data=json.loads(body)
            if 'remark' in data:
                continue
            result=[]
            for el in data['elements']:
                geo=el.get('center',el)
                keys=MENU_KEYS+['opening_hours','name','cuisine','phone','contact:phone','addr:city','addr:housenumber','addr:street']
                tags={k:el['tags'][k] for k in keys if k in el['tags'] and len(el['tags'][k])<800}
                result.append(dict(type=el['type'],id=el['id'],lat=geo['lat'],lon=geo['lon'],tags=tags))
            return result
        except (ValueError,KeyError,OSError,http.client.HTTPException):
            continue
    raise RuntimeError('directory offline')


def map_urls(tags):
    for key in MENU_KEYS:
        url=tags.get(key,'').replace('http://','https://',1)
        try:
            host=refresh.valid(url).hostname
            if not re.search(r'(^|\.)(jina\.ai|facebook\.com|instagram\.com|twitter\.com|tiktok\.com|x\.com|google\.com|yelp\.com)$',host):
                yield url
        except ValueError:
            continue


@functools.lru_cache(maxsize=100)
def pages(url,period):
    urls=[url]
    out=[]
    started=time.monotonic()
    for target in urls:
        if time.monotonic()-started>14:break
        try:
            source,mime,body=refresh.fetch(target,requester=get)
            if 'html' not in mime:continue
            text,links=refresh.extract(source,mime,body,headings=True)
            if target==url:
                urls.extend(links[:2])
            text='\n'.join(refresh.compact(x) for x in text.splitlines() if refresh.compact(x))
            if text.strip():
                out.append({'source':source,'text':text[:65000]})
        except (OSError,ValueError,UnicodeError,http.client.HTTPException):
            continue
    return out


# Only a fixed, checksum-pinned, public English LSTM model is downloaded.
# No restaurant or user data is sent to the model host.
@functools.lru_cache(maxsize=1)
def model_path():
    path=Path(tempfile.mkdtemp(prefix='menu-ocr-'))
    status,_,_,data=get('https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/main/eng.traineddata',5_000_000,8)
    if status!=200 or hashlib.sha256(data).hexdigest()!='7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2':
        raise ValueError('model unavailable')
    (path/'eng.traineddata').write_bytes(data)
    return str(path)


def documents(body,deadline):
    model=''
    try:
        model=model_path()
    except (ValueError,OSError,http.client.HTTPException):
        pass
    remaining=deadline-time.monotonic()
    if remaining<1:return []
    worker=Path(__file__).resolve().parents[1]/'tools/menu_vision.py'
    result=subprocess.run([sys.executable,str(worker),model],input=body,timeout=min(12,remaining),
          capture_output=True,check=True,env={'OMP_THREAD_LIMIT':'1','PYTHONPATH':os.pathsep.join(sys.path)})
    return json.loads(result.stdout)


def name_key(value):
    return re.sub('[^a-z0-9]','',re.sub(r"['’]s\b",'',refresh.norm(value)))


def matches_branch(name,number,phone,text):
    sample=refresh.norm(text[:4000])
    digits=re.sub(r'\D','',phone)[-10:]
    contact=len(digits)==10 and digits in re.sub(r'\D','',sample)
    address=number and re.search(r'\b'+re.escape(number)+r'\s+[a-z0-9]',sample)
    # Ordering systems sometimes shorten "Name & Ramen" to "Name".
    brand=name_key(name.split(' & ')[0])
    return bool((address or contact) and brand and brand in name_key(sample)
                and (len(brand)>=5 or name_key(name) in name_key(sample)))


@functools.lru_cache(maxsize=120)
def expanded(url,period,name,number,phone,city,alternates):
    """Bounded crawl of listed pages, linked menus and location-specific alternatives."""
    pages_out,issues,seen=[],set(),set()
    work=[(url,0,False)]+[(u,0,True) for u in alternates if u!=url]
    deadline=time.monotonic()+35
    media=0
    def bounded(target,limit=None):
        remaining=deadline-time.monotonic()
        if remaining<1:raise TimeoutError()
        return get(target,limit or (14_000_000 if sources.DOCUMENT.search(target) else 4_000_000),min(6,remaining))
    while work and len(seen)<7 and time.monotonic()<deadline:
        target,depth,alternate=work.pop(0)
        if target in seen:continue
        seen.add(target)
        try:
            source,mime,body=refresh.fetch(target,requester=bounded)
            seen.add(source)
            if body.startswith(b'%PDF-') or mime.startswith(('image/png','image/jpeg','image/webp')):
                if media>=2:continue
                media+=1
                docs=documents(body,deadline)
                if not docs:issues.add('document')
                for doc in docs:
                    pages_out.append(dict(doc,source=source,review=True))
                continue
            if 'html' not in mime:
                issues.add('format')
                continue
            text,items,links=sources.parse(source,body,city)
            host=refresh.valid(source).hostname.removeprefix('www.')
            external=host!=refresh.valid(url).hostname.removeprefix('www.')
            linked=external or alternate or sources.allowed(host,sources.PARTNERS)
            if linked and not matches_branch(name,number,phone,text):
                # A manually mapped backup can omit the street number. Require
                # a matching name and keep all alternate sources review-only.
                if not (alternate and not sources.allowed(host,sources.PARTNERS) and name_key(name) and name_key(name) in name_key(text[:3000])
                        and host==refresh.valid(target).hostname.removeprefix('www.')):
                    issues.add('identity')
                    continue
            review=linked
            if text or items:
                pages_out.append(dict(source=source,text=text,items=items,kind='linked' if linked else 'html',review=review))
            else:issues.add('empty')
            if len(items)>=5 or len(re.findall(r'\$\s*\d',text))>=15:break
            if depth<2:
                for link in links[:6]:
                    if link in seen:continue
                    if sources.DOCUMENT.search(link) and not sources.IGNORE.search(link):
                        work.insert(0,(link,depth+1,alternate))
                    else:work.append((link,depth+1,alternate and refresh.valid(link).hostname.removeprefix('www.')==host))
        except ValueError as exc:
            reason=str(exc)
            issues.add('policy' if 'robots' in reason else 'size' if 'large' in reason else 'unavailable')
        except (OSError,UnicodeError,http.client.HTTPException,subprocess.SubprocessError,RecursionError):
            issues.add('unavailable')
    if time.monotonic()>=deadline:issues.add('timeout')
    return dict(pages=pages_out,reasons=sorted(issues))


def search(params):
    if set(params)=={'city'}:
        name=params['city'].strip()
        if not 1<=len(name)<=85:
            raise ValueError('invalid city')
        code,_,_,data=get('https://geocoding-api.open-meteo.com/v1/search?'+urlencode({'name':name,'count':12,'language':'en'}))
        if code!=200:raise RuntimeError('geocoder unavailable')
        return json.loads(data)
    if set(params)-{'lat','lng','km','id','reader'} or params.get('reader','2') not in ('2','3'):
        raise ValueError('unknown parameters')
    lat,lng,km=round(float(params['lat']),4),round(float(params['lng']),4),int(params['km'])
    if not (-90<=lat<=90 and -180<=lng<=180 and km in (2,5,10,20)):
        raise ValueError('invalid location')
    oid=params.get('id')
    if oid is not None and not re.fullmatch('[nwr][0-9]{1,16}',oid):
        raise ValueError('invalid place')
    period=int(time.time()/1800)
    with mutex:
        rows=nearby(lat,lng,km,period)
    if oid is None:return {'elements':rows}
    tags=next((e['tags'] for e in rows if e['type'][0]+str(e['id'])==oid),{})
    urls=list(dict.fromkeys(map_urls(tags)))
    if not urls:raise ValueError('unknown place')
    url,*other=urls
    if params.get('reader') in ('2','3'):
        alternate=sources.listed(tags,oid)
        if alternate and alternate not in urls:other.append(alternate)
        args=(url,period,tags['name'],tags.get('addr:housenumber',''),
                        tags.get('phone') or tags.get('contact:phone',''),tags.get('addr:city',''),tuple(other))
        if params['reader']=='2':return expanded(*args)
        with ThreadPoolExecutor(max_workers=1) as executor:
            extra=executor.submit(webmenu.extra,tags,oid,[url,*other],get)
            primary=expanded(*args)
            try:
                status,more=extra.result()
                return webmenu.combine(primary,tags,url,status,more,alternate)
            except (ValueError,OSError,TypeError,http.client.HTTPException):
                return dict(primary,web='offline')
    return {'pages':pages(url,period)}


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        params={}
        if self.headers.get('Origin',ORIGIN)!=ORIGIN:
            return self.send_error(403)
        try:
            params=dict((k,v[0]) for k,v in parse_qs(urlsplit(self.path).query,max_num_fields=12).items() if k in ('lat','lng','km','id','city','reader'))
            data=search(params)
            status=200
        except (ValueError,KeyError,OverflowError):
            status,data=400,{'error':'Check city coordinates, search distance and restaurant ID.' if len(params)>=3 else 'Missing city coordinates or distance.'}
        except Exception:
            status,data=503,{'error':'Directory unavailable.'}
        body=json.dumps(data,ensure_ascii=False,separators=(',',':')).encode()
        self.send_response(status)
        self.send_header('Access-Control-Allow-Origin',ORIGIN)
        self.send_header('Content-Type','application/json; charset=utf-8')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Cache-Control','public, max-age=600, s-maxage=900' if status==200 else 'no-store')
        self.send_header('Content-Length',str(len(body)))
        self.end_headers()
        self.wfile.write(body)

