"""Public directory and menu reader. Never accept a URL or a dietary request."""
import functools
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

from tools import refresh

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
                keys=MENU_KEYS+['name','cuisine','phone','contact:phone','addr:city','addr:housenumber','addr:street']
                tags={k:el['tags'][k] for k in keys if k in el['tags'] and len(el['tags'][k])<800}
                result.append(dict(type=el['type'],id=el['id'],lat=geo['lat'],lon=geo['lon'],tags=tags))
            return result
        except (ValueError,KeyError,OSError,http.client.HTTPException):
            continue
    raise RuntimeError('directory offline')


def website(rows,oid):
    for el in rows:
        if el['type'][0]+str(el['id'])!=oid:
            continue
        for key in MENU_KEYS:
            url=el['tags'].get(key,'').replace('http://','https://',1)
            try:
                host=refresh.valid(url).hostname
                if not re.search(r'(^|\.)(jina\.ai|facebook\.com|instagram\.com|twitter\.com|tiktok\.com|x\.com|google\.com|yelp\.com)$',host):
                    return url
            except ValueError:
                pass
    raise ValueError('unknown place')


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


def search(params):
    if set(params)=={'city'}:
        name=params['city'].strip()
        if not 1<=len(name)<=85:
            raise ValueError('invalid city')
        code,_,_,data=get('https://geocoding-api.open-meteo.com/v1/search?'+urlencode({'name':name,'count':12,'language':'en'}))
        if code!=200:raise RuntimeError('geocoder unavailable')
        return json.loads(data)
    if set(params)-{'lat','lng','km','id'}:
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
    return {'pages':pages(website(rows,oid),period)}


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        params={}
        if self.headers.get('Origin',ORIGIN)!=ORIGIN:
            return self.send_error(403)
        try:
            params=dict((k,v[0]) for k,v in parse_qs(urlsplit(self.path).query,max_num_fields=12).items() if k in ('lat','lng','km','id','city'))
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

