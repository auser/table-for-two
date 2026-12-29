"""Public web search, location checks and bounded menu retrieval."""
import functools
import http.client
import json
import re
import threading
import time
from urllib.parse import urlencode, urlsplit
from tools import refresh, menu_sources

# Prior web results are leads only. Fetch the current page and check the
# branch every time. No snippets, ingredients or match decisions are stored.
HINTS={
 'w257546122':('https://menuwithpricesonline.com/sushi-tomi-menu/ca/mountain-view/',),
 'w117146472':('https://order.online/en-US/store/yoshi-sushi-23667063',),
 'n2128203210':('https://www.allmenus.com/ca/sunnyvale/486711-truya-sushi-sv/menu/',),
 'w609011465':('https://www.allmenus.com/ca/mountain-view/673635-hanabi-sushi/menu/',
               'https://www.grubhub.com/restaurant/hanabi-sushi-1040-n-rengstorff-ave-mountain-view/2064448'),
 'w232153556':('https://www.kanjisushiramen.com/mdhgt1op/kanji-sushi-and-ramen-palo-alto-94306/order-online',
               'https://www.grubhub.com/restaurant/kanji-sushi--ramen-4131-el-camino-way-palo-alto/8746000'),
 'n3098142629':('https://www.allmenus.com/ca/los-altos/837294-sumika/menu/','https://sumika.netwaiter.com/los-altos/menu'),
 'w116294369':('https://www.beyondmenu.com/52988/los-altos/sumo-sushi-boat-los-altos-94022.aspx',),
 'w231480816':('https://www.grubhub.com/restaurant/dohatsuten-799-san-antonio-rd-palo-alto/2295479',
               'https://order.online/store/dohatsuten-ramen-tapas-895608'),
 'n14127553901':('https://www.ubereats.com/store/senro-sushi/U2WdtxciWD6Qva5H7glb5w',)
}
aliases=dict(zip('street avenue north south west east boulevard road drive lane highway'.split(),
                 'st ave n s w e blvd rd dr ln hwy'.split()))


def words(text):
    return ' '.join(aliases.get(w,w) for w in re.findall('[a-z0-9]+',refresh.norm(re.sub(r"['’]s\b",'',text))))


def brand(name,text):
    key=words(name.split(' & ')[0])
    return len(key)>=4 and (' '+key+' ') in (' '+words(text)+' ')


def branch(tags,text):
    """A house number alone also looks like a price, so require a full street or phone."""
    sample=text[:5000]+'\n'+text[-1500:]
    if not brand(tags['name'],sample):return False
    digits=re.sub(r'\D','',tags.get('phone') or tags.get('contact:phone',''))[-10:]
    phone=len(digits)==10 and re.search(r'(?<!\d)(?:1[ .-]?)?'+r'[^\d\n]{0,4}'.join(digits)+r'(?!\d)',sample)
    number=tags.get('addr:housenumber')
    street=tags.get('addr:street')
    city=words(tags.get('addr:city',''))
    location=' '+words(sample)+' '
    if number and street:
        address=' '+words(number+' '+street)+' '
        if address in location and (not city or ' '+city+' ' in location or phone):return True
    return bool(phone)


def host(url):
    return refresh.valid(url).hostname.removeprefix('www.')


def family(url):
    domain=host(url)
    for group in [('order.online','doordash.com'),('grubhub.com','seamless.com','allmenus.com'),('toasttab.com','toast.app','toast.site'),
                  ('ubereats.com','postmates.com')]:
        if menu_sources.allowed(domain,group):return group[0]
    return '.'.join(domain.split('.')[-2:])


lock=threading.Lock()
next_request=0
errors=(OSError,ValueError,http.client.HTTPException,RecursionError)


@functools.lru_cache(maxsize=1000)
def discover(query,day,get):
    global next_request
    with lock:
        wait=next_request-time.monotonic()
        if wait>4:return 'limited',()
        if wait>0:time.sleep(wait)
        next_request=time.monotonic()+1.1
    try:
        code,_,_,body=get('https://api.mwmbl.org/api/v2/search/?'+urlencode({'q':query}),500000,5)
        if code==429:
            with lock:next_request=time.monotonic()+65
            return 'limited',()
        if code!=200:return 'offline',()
        data=json.loads(body)
        if not isinstance(data,dict) or not isinstance(data.get('results'),list):return 'offline',()
        return 'searched',tuple((r.get('url'),r.get('title')) for r in data['results'][:15] if isinstance(r,dict))
    except errors:return 'offline',()


def candidates(tags,oid,urls,get):
    query=' '.join(filter(None,[tags['name'],tags.get('addr:housenumber'),tags.get('addr:street'),tags.get('addr:city'),'menu']))
    status,hits=discover(query[:200],int(time.time()/86400),get)
    choices=[]
    for url,title in hits:
        if not isinstance(title,str) or not isinstance(url,str) or len(url)>800:continue
        if not brand(tags['name'],title) or not re.search(r'menu|order|restaurant|delivery',title+' '+url,re.I):continue
        try:
            if urlsplit(url).query or not url.isascii() or menu_sources.IGNORE.search(url):continue
            if menu_sources.allowed(host(url),('google.com','facebook.com','youtube.com','instagram.com','yelp.com','tiktok.com','x.com')):continue
        except ValueError:continue
        choices.append(url.split('#')[0])
    hints=HINTS.get(oid,())
    selected=[u for u in dict.fromkeys(choices+list(hints)) if u not in urls][:3]
    return status,selected


def extra(tags,oid,urls,get):
    status,targets=candidates(tags,oid,urls,get)
    deadline=time.monotonic()+16
    pages=[]
    def bounded(url,limit=4000000):
        left=deadline-time.monotonic()
        if left<1:raise TimeoutError()
        return get(url,limit,min(left,5))
    for url in targets:
        if time.monotonic()>=deadline:break
        try:
            source,mime,body=refresh.fetch(url,requester=bounded)
            if 'html' not in mime or source in urls:continue
            text,items,_=menu_sources.parse(source,body,tags.get('addr:city',''))
            if not branch(tags,text):continue
            pages.append(dict(source=source,text=text,items=items,review=True,kind='web'))
        except errors:continue
    return status,pages


def combine(result,tags,url,status,web,listed=None):
    # The cached map response is also served to older clients. Never mutate it.
    # Only count a document as the restaurant's own if the mapped site
    # links directly to it and identifies itself by name and city or address.
    mapped_home=any(host(p['source'])==host(url) and p['kind']=='html' and
                    (branch(tags,p['text']) or (tags.get('addr:city') and brand(tags['name'],p['text'][:300])
                     and words(tags['addr:city']) in words(p['text'][:300]))) for p in result['pages'])
    pages=[]
    seen=set()
    for page in result['pages']+web:
        key=(page['source'],page.get('page'))
        if key in seen:continue
        seen.add(key)
        mapped=host(page['source'])==host(url)
        doc=page['kind'] in ('pdf','ocr')
        identified=branch(tags,page['text'])
        # A locally hosted menu linked by the mapped restaurant can support
        # its own verified order page. A document alone cannot establish identity.
        # A curated ordering link is bound to the exact map ID, name and
        # street number. Additionally check the address on the order page.
        order=bool(listed and page['source']==listed and identified and
                   menu_sources.allowed(host(listed),menu_sources.PARTNERS) and
                   tags.get('addr:street') and tags.get('addr:housenumber') and
                   ' '+words(tags['addr:housenumber']+' '+tags['addr:street'])+' ' in ' '+words(page['text'][:4000])+' ')
        pages.append(dict(page,branch=identified,anchor=order or (mapped and (identified or (doc and mapped_home))),
                          family=family(page['source'])))
    return dict(result,pages=pages,web=status)
