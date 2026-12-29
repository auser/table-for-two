"""Build a bounded public catalog. No credentials or personal profile are needed."""
import concurrent.futures as futures
import datetime as dt
import hashlib
import ipaddress
import json
import os
from pathlib import Path
import re
import socket
import subprocess
import tempfile
import threading
import time
import unicodedata
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit, urlencode
from urllib.robotparser import RobotFileParser

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public/catalog.json'
CACHE = ROOT / '.cache/catalog.json'
TODAY = dt.date.today()
UA = 'TableForTwo/1.0 (+https://github.com/auser/table-for-two)'
QUERY = '''[out:json][timeout:40];
nwr["amenity"~"^(restaurant|fast_food)$"]["cuisine"~"japanese|sushi|thai|vietnamese|pho|yakitori",i]
  [~"^(website|contact:website|website:menu|menu:website)$"~"^https?://"]
  (37.18,-122.53,37.812,-121.70);
out center tags;'''
CITIES = ['San Francisco','Daly City','Colma','South San Francisco','San Bruno','Millbrae',
          'Burlingame','Hillsborough','San Mateo','Foster City','Belmont','San Carlos',
          'Redwood City','Redwood Shores','Atherton','Menlo Park','East Palo Alto','Palo Alto',
          'Los Altos','Mountain View','Santa Clara','San José','San Jose','Sunnyvale','Campbell','Milpitas','Cupertino','Brisbane','Pacifica']
CITIES = {x.casefold():x for x in CITIES}
CITIES['san josé']='San Jose'
SOUTH={'San Jose','Mountain View','Santa Clara','Sunnyvale','Cupertino','Milpitas','Campbell'}
rules, locks, last = {}, {}, {}


def norm(s):
    return ''.join(c for c in unicodedata.normalize('NFD', s.lower()) if not unicodedata.combining(c))


def compact(s):
    return ' '.join(s.split())


def valid(url):
    """Accept ordinary HTTPS DNS names only. Never allow credentials or network-local URLs."""
    if not isinstance(url, str) or len(url) > 1500 or re.search(r'[\s\\\x00-\x1f]', url):
        raise ValueError('bad URL')
    u = urlsplit(url)
    if (u.scheme != 'https' or not re.fullmatch(r'(?i)[a-z0-9.-]+\.[a-z]{2,63}', u.netloc)
            or u.netloc.lower().endswith(('.local','.internal','.localhost','.home','.lan'))):
        raise ValueError('unsupported host')
    return u


def request(url, limit=3000000, timeout=12):
    """Pin a public IPv4 answer for this one request. Redirects are handled separately."""
    host = valid(url).hostname
    ips = {item[4][0] for item in socket.getaddrinfo(host, 443, socket.AF_INET, socket.SOCK_STREAM)}
    if not ips or not all(ipaddress.ip_address(ip).is_global and not ipaddress.ip_address(ip).is_multicast for ip in ips):
        raise ValueError('non-public address')
    with tempfile.TemporaryDirectory() as tmp:
        body = Path(tmp) / 'body'
        cmd = ['curl','-q','--silent','--show-error','--globoff','--noproxy','*','--proto','=https',
               '--connect-timeout','6','--max-time',str(timeout),'--max-filesize',str(limit),
               '--resolve',host+':443:'+','.join(sorted(ips)),'-A',UA,'-o',str(body),
               '-w','%{http_code}\n%{redirect_url}\n%{content_type}',url]
        res = subprocess.run(cmd, timeout=timeout+3, capture_output=True, check=True)
        status, redirect, mime = res.stdout.decode('utf8', 'replace').split('\n',2)
        if body.stat().st_size > limit:
            raise ValueError('body too large')
        return int(status),redirect,mime,body.read_bytes()


def fetch(url,requester=request):
    for _ in range(4):
        u = valid(url)
        host = u.hostname
        with locks.setdefault(host, threading.Lock()):
            if host not in rules:
                robots = RobotFileParser()
                status, _, _, text = requester('https://'+host+'/robots.txt', 512000)
                if status not in (200,404,410):
                    raise ValueError('unable to verify robots rules')
                robots.parse(text.decode('utf8','replace').splitlines() if status == 200 else [])
                rules[host] = robots
                last[host] = time.monotonic()
            robots = rules[host]
            delay = max(1,robots.crawl_delay('TableForTwo') or 0)
            rate = robots.request_rate('TableForTwo')
            if rate:
                delay = max(delay,rate.seconds/max(rate.requests,1))
            if delay>10 or not robots.can_fetch('TableForTwo',url):
                raise ValueError('robots limits')
            time.sleep(max(0,last[host]+delay-time.monotonic()))
            try:
                status, redirect, mime, body = requester(url)
            finally:
                last[host] = time.monotonic()
        if status==200:
            return url,mime,body
        if not (status in (301,302,303,307,308) and redirect):
            break
        url = redirect
    raise ValueError('unavailable')


class Menu(HTMLParser):
    breaks = {'li','p','div','tr','h1','h2','h3','h4','h5','br','article','section','dt','dd'}
    hidden = {'script','style','svg','noscript','nav','footer','template'}
    def __init__(self,headings=False):
        super().__init__()
        self.headings=headings
        self.parts, self.links, self.skip = [], [], 0
    def handle_starttag(self, tag, attrs):
        if tag in self.hidden:
            self.skip += 1
        if tag=='a':
            self.links.append(dict(attrs).get('href') or '')
        if tag in self.breaks:
            self.parts.append('\n')
        if self.headings and not self.skip and tag in ('h2','h3','h4','h5','dt'):
            self.parts.append('### ')
    def handle_endtag(self, tag):
        if tag in self.hidden:
            self.skip=max(0,self.skip-1)
        if tag in self.breaks:
            self.parts.append('\n')
    def handle_data(self,data):
        if not self.skip:
            self.parts.append(data)


def extract(url,mime,body,headings=False):
    if body.startswith(b'%PDF-'):
        pdf=subprocess.run(['pdftotext','-f','1','-l','12','-layout','-','-'],input=body,
                           capture_output=True,timeout=12,check=True)
        return re.sub(r' {5,}', '\n', pdf.stdout.decode('utf8','replace')),[]
    if 'html' not in mime and not mime.startswith('text/plain'):
        return '',[]
    menu=Menu(headings)
    menu.feed(body.decode('utf8','replace'))
    matches=[]
    for raw in menu.links:
        target=urljoin(url,raw).split('#')[0]
        if re.search(r'(menu|dinner|\.pdf\b)',target,re.I) and target!=url:
            try:
                if valid(target).hostname.removeprefix('www.')==valid(url).hostname.removeprefix('www.'):
                    matches.append(target)
            except ValueError:
                continue
    return ' '.join(menu.parts),list(dict.fromkeys(matches))[:2]


# Existing entries point to specific dishes. A different preparation must not
# overwrite the reviewed excerpt just because it mentions the same protein.
ANCHORS = {
    'p0': r'salmon shioyaki|broiled salmon,? lightly salted',
    'p1': r'emerald salmon|steamed salmon',
    'p3': r'sashimi ippin',
    'p4': r'^thigh \(salt / sauce\)|^chicken thigh \(salt',
    'p6': r'chu.chee salmon|grilled salmon with chu.chee',
    'p8': r'salmon shioyaki|grilled salmon,? lightly salted',
    'p10': r'momo \(chicken thigh\)',
    'p15': r'sake sashimi',
    'p13': r'grilled salmon',
}


def excerpt(lines,j):
    line=lines[j]
    if len(line)<48:
        for extra in lines[j+1:j+3]:
            if re.fullmatch(r'\$?[0-9.]+',extra):
                continue
            if (len(extra)<160 and not re.search(r'^(?:[A-Z]?\d+[ .)-]|\(\d+\)|\$)|\$\d',extra)
                    and re.search(r'^([Ss]erved |[Ww]ith |[Cc]hoose |[Cc]hoice |[Gg]rilled |[Ss]teamed |[Bb]roiled |[Ff]resh |[Ss]liced |[Ii]ncludes |[Ss]almon,|[Cc]hicken,|[a-z])',extra)):
                line+=' '+extra
            break
    return ' '.join(compact(line).split()[:22])[:200]


def dishes(text,cuisine,entry=None):
    """Capture short menu evidence, not full menus. Never infer a missing ingredient."""
    lines=[compact(t) for t in text.splitlines() if compact(t)]
    found={}
    for j,line in enumerate(lines):
        if len(line)>450:
            continue
        s=norm(line)
        if entry and entry['id'] in ANCHORS:
            if re.search(ANCHORS[entry['id']],s):
                sample=excerpt(lines,j)
                if 'salmon' in norm(sample) or entry['type']=='skewer':
                    return {entry['type']:sample}
            continue
        if any(x in s for x in ('no substitution','combination platter','assorted skewers')):
            continue
        kind=None
        if re.search(r'\b(pho ga|chicken pho|pho chicken|chicken noodle soup)\b',s) and cuisine==3 and 'pho you' not in s:
            kind='pho'
        elif re.search(r'\b(chicken thighs?|momo \(chicken thigh\))\b',s) and cuisine in (0,2):
            kind='skewer'
        elif 'salmon' in s and not re.search(r'\b(smoked|rolls?|tartare|bacon|roe|skin)\b',s):
            if 'sashimi' in s or ('sake' in s and cuisine in (0,2)):
                kind='raw'
            elif cuisine==1:
                kind='thai'
            elif cuisine!=3 and re.search('shioyaki|grilled|broiled|steamed|baked',s):
                kind='grill'
        if kind:
            sample=excerpt(lines,j)
            def score(value):
                return (bool(re.search('fried|salad|teriyaki|marinated|spicy|combo',norm(value))),len(value))
            if kind not in found or score(sample)<score(found[kind]):
                found[kind]=sample
    return found


def candidates(data):
    for obj in data['elements']:
        tags=obj.get('tags',{})
        loc=obj.get('center',obj)
        lat,lon=loc.get('lat',0),loc.get('lon',0)
        city=CITIES.get(tags.get('addr:city','').casefold())
        if not city and 37.7085<lat<37.81 and -122.515<lon<-122.355:
            city='San Francisco'
        name=compact(tags.get('name',''))[:95]
        if not city or not name:
            continue
        cuisine=norm(tags.get('cuisine',''))
        idx=3 if re.search('vietnamese|pho',cuisine) else 1 if 'thai' in cuisine else 2 if 'sushi' in cuisine else 0
        url=next((tags[k] for k in ['website:menu','menu:website','website','contact:website'] if tags.get(k,'').startswith(('http://','https://'))),'').replace('http://','https://',1)
        try:
            valid(url)
        except ValueError:
            continue
        phone=re.sub(r'\D','',tags.get('phone',tags.get('contact:phone',''))).removeprefix('1')
        address=compact(' '.join(tags.get('addr:'+f,'') for f in ['housenumber','street']))[:110]
        oid=obj['type'][0]+str(int(obj['id']))
        yield dict(name=name,city=city,cuisine=idx,address=address,area='',id='osm'+oid,
                   phone=phone if len(phone)==10 else '',url=url,i=int(obj['id'])%10,
                   coordinates=[lat,lon], openingHours=tags.get('opening_hours',''))


def discovery():
    url='https://overpass-api.de/api/interpreter?'+urlencode({'data':QUERY})
    status,_,_,raw=request(url,15000000,55)
    if status!=200:
        raise ValueError('Overpass unavailable')
    obj=json.loads(raw)
    if 'remark' in obj:
        raise ValueError('incomplete discovery')
    return list(candidates(obj))


# Keep several independently reviewable dishes at one restaurant. Only
# attach lines with a recognizable dish name, never aggregate a full menu.
EXTRAS = re.compile(r'\b(avocado roll|kappa maki|cucumber roll|vegetable roll|veggie roll|'
                    r'vegetable tempura|inari sushi|vegetable ramen|vegan ramen|chicken teriyaki|'
                    r'teriyaki chicken|chicken satay|beef teriyaki|beef noodle soup|'
                    r'chicken katsu|tofu fried rice|vegetable fried rice|vegetarian pho|pho chay|'
                    r'lemongrass tofu|vegetable pho|tofu curry|vegetable curry|eggplant tofu|'
                    r'pad thai|pad see ew|papaya salad|som tum|basil chicken|chicken fried rice|'
                    r'grilled chicken wings|chicken noodle soup|pho ga|salmon sashimi|chicken pho)\b',re.I)


def alternatives(text,source,p):
    lines=[compact(t) for t in text.splitlines() if compact(t)]
    out=list(p.get('options',[]))
    seen={norm(x['dish']) for x in out}|{norm(p.get('dish',''))}
    for j,line in enumerate(lines):
        if len(out)>=7:
            break
        m=EXTRAS.search(norm(line))
        if not m or m.start()>10 or len(line)>145 or m[0] in seen:
            continue
        if re.search(r'[a-z]{3}',norm(line)[:m.start()]):
            continue
        label=m[0]
        if label in {'chicken noodle soup','pho ga','chicken pho'} and p.get('type')=='pho':
            continue
        seen.add(label)
        out.append(dict(dish=label.capitalize(),evidence=excerpt(lines,j),source=source,
                        checked=str(TODAY),type='raw' if 'sashimi' in label else 'other'))
    return out


def inspect_place(p):
    urls=[p['url']]
    for url in urls:
        try:
            source,mime,body=fetch(url)
            text,links=extract(source,mime,body)
            if url==p['url']:
                urls.extend(links)
            items=dishes(text,p['cuisine'],p)
            options=alternatives(text,source,p)
            if not p.get('type') and not items and options:
                first=options.pop(0)
                return dict(p,**first,options=options,note='Check ingredients with the kitchen.')
            if p.get('type') and p['type'] not in items:
                continue
            if items:
                kind=p.get('type') or ('raw' if 'raw' in items and p['cuisine']==2 else next(iter(items)))
                return dict(p,type=kind,source=source,evidence=items[kind],checked=str(TODAY),options=options,
                            dish=p.get('dish') or {'grill':'Cooked salmon','raw':'Salmon sashimi',
                            'skewer':'Chicken thigh','thai':'Salmon with rice','pho':'Chicken phở'}[kind],
                            note=p.get('note') or 'The menu mentions a related item. Ask whether this custom preparation is available.')
        except Exception:
            continue
    return None


def dedup(rows):
    seen=set()
    for p in rows:
        name=re.sub('[^a-z0-9]','',norm(p['name']))
        keys={(p['city'],name)}
        if p.get('phone'):
            keys.add((p['city'],p['phone']))
        if not keys & seen:
            seen.update(keys)
            yield p


def build(starters,prior,discovered,worker=inspect_place):
    old={p['id']:p for p in prior.get('places',[])}
    known={p['id']:p for p in starters}
    # Cache only public website coordinates, never user profile data. During a
    # discovery outage these allow another menu scan without a directory query.
    pool_rows=discovered or prior.get('directory',[])
    if not pool_rows:
        fields=('name','city','cuisine','address','area','id','phone','url','i')
        pool_rows=[{k:p[k] for k in fields} for p in old.values() if p['id'].startswith('osm')]
    candidates=list(dedup([*starters,*pool_rows]))[len(starters):]
    # Rotate through restaurant websites over time, including previously missed menus.
    week=str(TODAY)
    candidates.sort(key=lambda p:hashlib.sha256((week+p['id']).encode()).digest())
    if not prior.get('anchors'):
        # Recheck early cached matches after the parser upgrade.
        candidates.sort(key=lambda p:p['id'] not in old)
    # Reserve a slice per focus city so the largest city's listings cannot
    # crowd out Mountain View, Santa Clara or San Jose.
    picks=[]
    for city in ('Mountain View','Santa Clara','San Jose'):
        picks.extend([p for p in candidates if p['city']==city][:7])
    jobs=starters+(picks+[p for p in candidates if p not in picks])[:48]
    with futures.ThreadPoolExecutor(max_workers=5) as pool:
        hits=[p for p in pool.map(worker,jobs) if p]
    for p in old.values():
        if p['id'] in known:
            p={**p,**{k:v for k,v in known[p['id']].items() if k in ('mapId','coordinates','openingHours')}}
        if (p['id'].startswith('osm') or (prior.get('anchors') and p.get('source'))) and (TODAY-dt.date.fromisoformat(p['checked'])).days<=90:
            if p['id'] in known and not p.get('options'):
                p={**p,'options':known[p['id']].get('options',[])}
            known[p['id']]=p
    for p in hits:
        known[p['id']]=dict(p,first=old.get(p['id'],{}).get('first',str(TODAY)))
    rows=list(dedup(known.values()))
    # Public OSM snapshot for pre-upgrade cached entries. Fresh tags win,
    # including an empty schedule when a contributor removes hours.
    snapshot=json.loads((ROOT/'tools/locations.json').read_text())
    mapped={p['id']:p for p in pool_rows if p.get('coordinates')}
    for p in rows:
        source=mapped.get(p.get('mapId',p['id']))
        if not source and not p.get('coordinates'):
            source=snapshot.get(p['id'])
        if source:
            p.update(coordinates=source['coordinates'],openingHours=source.get('openingHours',''))
        p['fresh']=p['id'] in {v['id'] for v in hits}
    return dict(anchors=True,places=rows,attempted=len(jobs),matched=len(hits),date=str(TODAY),
                discovered=len(discovered),discoveryOK=bool(discovered))


def main():
    starters=json.loads((ROOT/'public/starters.json').read_text())
    previous=json.loads(CACHE.read_text()) if CACHE.exists() else {}
    try:
        new=discovery()
    except Exception as exc:
        print('::warning::OpenStreetMap unavailable. Retaining previous matches.',type(exc).__name__)
        new=[]
    report=build(starters,previous,new)
    if not report['matched']:
        print('::warning::No new menu evidence. Serving retained and starter entries only.')
    # Keep supplemental, unverified ordering pages out of the ranked cache.
    import sys
    sys.path.insert(0, str(ROOT))
    from tools import review_sources
    supplemental=review_sources.collect()
    data=json.dumps(dict(report,reviewSources=supplemental),ensure_ascii=False)
    CACHE.parent.mkdir(exist_ok=True)
    CACHE.write_text(json.dumps(dict(report,directory=new or previous.get('directory',[])),ensure_ascii=False))
    OUT.write_text(data)
    summary=f"Checked {report['attempted']} sites, found menu evidence at {report['matched']}. Catalog size {len(report['places'])}."
    print(summary)
    if os.getenv('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'],'a') as log:
            print(summary,file=log)


if __name__=='__main__':
    main()
