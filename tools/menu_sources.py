"""Discover public menu links from the listed restaurant and its ordering partners."""
import json
import re
from urllib.parse import urljoin, urlsplit, unquote, quote
from tools import refresh

PARTNERS=('toasttab.com','toast.site','toast.app','menu11.com','chownow.com','chowbus.com',
          'order.online','doordash.com','square.site','squareup.com','clover.com','beyondmenu.com',
          'menufy.com','bentobox.com','popmenu.com','allmenus.com','grubhub.com','olo.com',
          'owner.com','order.store','ubereats.com','seamless.com','getbento.com','ezcater.com')
ASSETS=('wixstatic.com','squarespace-cdn.com','squarespace.com','cloudinary.com','website-files.com',
        'b-cdn.net','getbento.com','wp.com','popmenucloud.com','cafelink.com','filesusr.com')
# Alternate public listings for outdated or incomplete map entries. Never
# infer a branch from a city-center query or a fuzzy restaurant-name match.
ALTERNATES={
 'w257546122':('Sushi Tomi','635','https://sushitomi.us/'),
 'w117146472':("Yoshi's Sushi",'250','https://pos.chowbus.com/online-ordering/store/YoshiSushi-Los-Altos/14161'),
 'n4053643839':('Hon Sushi','1477','https://www.allmenus.com/ca/mountain-view/318866-hon-sushi/menu/'),
 'n2128203210':('Truya Sushi','415','https://www.beyondmenu.com/49132/sunnyvale/truya-sushi-sv-sunnyvale-94085.aspx'),
 'w116294369':('Sumo','335','https://sumosushiboat.com/'),
 'w231480816':('Dohatsuten','799','https://dohatsutenramen.com/en-US')
}
MENU=re.compile(r'menus?|lunch|dinner|brunch|omakase|sushi list|carte|メニュー',re.I)
ORDER=re.compile(r'order|pickup|takeout|delivery|to.go',re.I)
IGNORE=re.compile(r'logo|icon|accessibility|catering|privacy|gift.?card|newsletter|reward|login|checkout|wine|drinks?|beer|cocktails?',re.I)
DOCUMENT=re.compile(r'\.(?:pdf|png|jpe?g|webp)(?:$|[?/])',re.I)


def listed(tags,oid):
    alt=ALTERNATES.get(oid)
    if alt and (tags['name'],tags.get('addr:housenumber'))==alt[:2]:
        return alt[2]


def allowed(host,names):
    return any(host==x or host.endswith('.'+x) for x in names)


def best_links(url,links,city):
    host=refresh.valid(url).hostname.removeprefix('www.')
    choices={}
    for raw,label,image in links:
        if not raw or raw.startswith('#') or len(raw)>800:
            continue
        try:
            link=urljoin(url,raw.strip().replace(' ','%20')).split('#')[0]
            link=link.replace('http://','https://',1)
            if '__cf_chl' in link or re.search(r'[?&](?:token|session|auth|key)=',link,re.I):
                continue
            link=quote(link,safe=":/.%?&=+~@,-_()!")
            u=refresh.valid(link)
        except ValueError:
            continue
        if link.rstrip('/')==url.rstrip('/'):
            continue
        path=unquote(u.path)
        hint=label+' '+path
        if IGNORE.search(hint):
            continue
        same=u.hostname.removeprefix('www.')==host
        doc=bool(DOCUMENT.search(path))
        if not (same or allowed(u.hostname,PARTNERS) or (doc and allowed(u.hostname,ASSETS))):
            continue
        if image and not (MENU.search(hint) or MENU.search(urlsplit(url).path) and not label):
            continue
        if not (MENU.search(hint) or ORDER.search(hint) or path.lower().endswith('.pdf')):
            if not image:continue
        # A food hall can link to many unrelated stalls on the same host.
        if '/menu/' in urlsplit(url).path and path.startswith('/menu/') and path!=urlsplit(url).path:
            continue
        if city and any(x!=city.lower() and x in hint.lower().replace('-',' ')
                        for x in ('san jose','los altos','milpitas','sunnyvale','mountain view','palo alto')):
            continue
        score=0 if not image and MENU.search(hint) else 1 if ORDER.search(hint) else 2
        choices[link]=min(score,choices.get(link,10))
    return sorted(choices,key=choices.get)


def structured(node,depth=0):
    if depth>12:return
    if isinstance(node,list):
        for v in node[:300]:yield from structured(v,depth+1)
    elif isinstance(node,dict):
        if node.get('@type')=='MenuItem' and isinstance(node.get('name'),str):
            name=refresh.compact(node['name'])
            desc=node.get('description','')
            if name and len(name)<110 and isinstance(desc,str) and len(desc)<450:
                yield (name,refresh.compact(desc))
        for value in node.values():yield from structured(value,depth+1)


class Page(refresh.Menu):
    def __init__(self):
        super().__init__(headings=True)
        self.targets=[]
        self.anchor=None
        self.ld=False
        self.items=[]

    def handle_starttag(self,tag,attrs):
        super().handle_starttag(tag,attrs)
        a={k:v or '' for k,v in attrs}
        if tag=='script':self.ld=a.get('type')=='application/ld+json'
        elif tag=='a':
            self.anchor=[a.get('href'),a.get('aria-label',a.get('title','')),False]
            self.targets.append(self.anchor)
        elif tag in ('img','iframe','embed','object'):
            label=a.get('alt',a.get('title',''))
            if self.anchor:label+=' '+self.anchor[1]
            self.targets.append((a.get('data-src') or a.get('src') or a.get('data'),label.strip(),tag=='img'))
        if tag=='span' and not self.skip:self.parts.append(' ')

    def handle_data(self,text):
        if self.ld and len(text)<800000:
            try:
                self.items.extend(structured(json.loads(text)))
            except (ValueError,RecursionError):pass
        if self.anchor and len(self.anchor[1])<150:self.anchor[1]+=' '+text.strip()[:120]
        super().handle_data(text)

    def handle_endtag(self,tag):
        if tag=='a':self.anchor=None
        if tag=='script':self.ld=False
        super().handle_endtag(tag)


def parse(url,body,city):
    page=Page()
    page.feed(body.decode('utf8','replace'))
    text='\n'.join(refresh.compact(x) for x in ' '.join(page.parts).splitlines() if refresh.compact(x))
    return text[:65000],page.items[:90],best_links(url,page.targets,city)
