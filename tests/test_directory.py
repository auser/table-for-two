import unittest
from unittest.mock import patch
from api import directory as d


class DirectoryTests(unittest.TestCase):
    def test_bounded_input(self):
        for extra in [dict(km='50'),dict(lat='nan'),dict(id='https://example.org'),dict(lng='-200'),dict(url='https://example.org')]:
            with self.assertRaises(ValueError):
                d.search({**dict(lat='30',lng='-80',km='5'),**extra})

    def test_only_lookup_map_urls(self):
        place=dict(type='node',id=123,tags={'website':'https://example.org'})
        with patch.object(d,'nearby',return_value=[place]),patch.object(d,'pages',return_value=[]) as reader:
            params=dict(lat='30',lng='-80',km='5')
            self.assertEqual(d.search(params)['elements'],[place])
            with self.assertRaises(ValueError):
                d.search(dict(params,id='n42'))
            reader.assert_not_called()
            self.assertEqual(d.search(dict(params,id='n123')),{'pages':[]})
            self.assertEqual(reader.call_args.args[0],'https://example.org')

    def test_reject_nonpublic_dns(self):
        with patch.object(d.socket,'getaddrinfo',return_value=[(None,None,None,None,('127.0.0.1',443))]):
            with self.assertRaises(ValueError):
                d.get('https://example.org/')

    def test_heading_context(self):
        text,_=d.refresh.extract('https://example.org','text/html',b'<h3>Chicken satay</h3><p>With peanut sauce</p>',headings=True)
        self.assertIn('###',text)


    def test_links_and_structured_menu_data(self):
        body=b'''<a href="/food-1">Our Menu</a><a href="https://order.toasttab.com/store/x">Order Now</a>
        <a href="https://unknown.org/menu">Order</a><img alt="Dinner Menu" src="/image.jpg">
        <iframe src="/food.pdf"></iframe><a href="/order-san-jose">Order San Jose</a>
        <script type="application/ld+json">{"@graph":[{"@type":"MenuItem","name":"Tofu","description":"With soy sauce"}]}</script>'''
        _,items,links=d.sources.parse('https://example.org/',body,'Palo Alto')
        self.assertEqual(items,[('Tofu','With soy sauce')])
        self.assertEqual(set(links),{'https://example.org/food-1','https://order.toasttab.com/store/x',
                                    'https://example.org/image.jpg','https://example.org/food.pdf'})

    def test_location_specific_partner_and_document(self):
        root='https://example.org/'
        def fetch(url,requester):
            if url==root:
                return url,'text/html',b'<a href="https://order.toasttab.com/order/wrong">Order</a><a href="https://order.toasttab.com/order/right">Order</a><img alt="Menu" src="/menu.jpg">'
            if url.endswith('jpg'):return url,'image/jpeg',b'image'
            return url,'text/html',b'Example Sushi '+(b'250 Main Street' if url.endswith('right') else b'420 Main Street')
        with patch.object(d.refresh,'fetch',side_effect=fetch),patch.object(d,'documents',return_value=[dict(kind='ocr',page=1,text='Salmon roll 12')]):
            result=d.expanded(root,1,"Example's Sushi",'250','','',())
        self.assertIn('identity',result['reasons'])
        self.assertEqual({p['kind'] for p in result['pages'] if p['review']},{'linked','ocr'})
        self.assertFalse(any('wrong' in p['source'] for p in result['pages']))

    def test_vision_on_menu_photo_and_scanned_pdf(self):
        import os
        model=os.getenv('MENU_TEST_TESSDATA')
        if not model:self.skipTest('Set MENU_TEST_TESSDATA to the directory containing eng.traineddata')
        import io
        from PIL import Image, ImageDraw, ImageFont
        from tools.menu_vision import read
        image=Image.new('RGB',(700,180),'white')
        ImageDraw.Draw(image).text((40,50),'Chicken Teriyaki 14',fill='black',font=ImageFont.load_default(size=46))
        for fmt in ['PNG','JPEG','WEBP','PDF']:
            buf=io.BytesIO()
            image.save(buf,format=fmt)
            result=read(buf.getvalue(),model)
            self.assertEqual(result[0]['kind'],'ocr')
            self.assertIn('Chicken',result[0]['text'])

    def test_web_discovery_uses_only_mapped_location_and_refetches_result(self):
        import json
        from urllib.parse import parse_qs,urlsplit
        w=d.webmenu
        tags={'name':'Example Sushi','addr:city':'Palo Alto','addr:housenumber':'45',
              'addr:street':'West Main Street','private':'never send'}
        urls=[]
        def get(url,limit,timeout):
            urls.append(url)
            results=[dict(title='Example Sushi menu',url='https://alt.org/menu',content='Salmon with cream'),
                     dict(title='Example Sushi menu',url='https://alt.org/menu?token=x'),
                     dict(title='Other Restaurant',url='https://other.org/')]
            return 200,url,'application/json',json.dumps(dict(results=results)).encode()
        response=('https://alt.org/menu','text/html',b'Example Sushi 45 W Main St, Palo Alto <p>Tofu with rice</p>')
        with patch.object(w,'next_request',0),patch.object(d.refresh,'fetch',return_value=response) as read:
            status,pages=w.extra(tags,'n45',[],get)
        self.assertEqual(status,'searched')
        self.assertEqual(parse_qs(urlsplit(urls[0]).query),{'q':['Example Sushi 45 West Main Street Palo Alto menu']})
        read.assert_called_once()
        self.assertTrue(pages[0]['review'])
        self.assertIn('Tofu',pages[0]['text'])
        self.assertNotIn('cream',pages[0]['text'])
        self.assertFalse(w.branch(tags,'Example Sushi 45 Other Street, Palo Alto'))
        self.assertFalse(w.branch(tags,'Example Sushi 45 West Main Street, San Jose'))
        self.assertFalse(w.branch(tags,'Someone Else 45 West Main Street, Palo Alto'))

    def test_syndication_and_unverified_documents(self):
        w=d.webmenu
        self.assertEqual(w.family('https://order.online/store/42'),w.family('https://www.doordash.com/store/42'))
        self.assertEqual(w.family('https://www.allmenus.com/one'),w.family('https://grubhub.com/two'))
        url='https://example.org/menu.pdf'
        raw=dict(pages=[dict(source=url,kind='pdf',page=1,text='Example Sushi')])
        response=w.combine(raw,{'name':'Example Sushi'},url,'limited',[])
        self.assertFalse(response['pages'][0]['anchor'])
        self.assertNotIn('anchor',raw['pages'][0])

    def test_web_search_limits_keep_primary_menus(self):
        w=d.webmenu
        tags={'name':'Test Place','addr:street':'Linden'}
        with patch.object(w,'next_request',0):
            status,targets=w.candidates(tags,'n45',[],lambda *args:(429,None,None,b''))
            self.assertEqual((status,targets),('limited',[]))
            self.assertEqual(w.discover('Other place',1,lambda *args:self.fail('cooldown skipped')),('limited',()))
