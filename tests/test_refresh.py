import json
import unittest
from unittest.mock import patch
from tools import refresh as r

class RefreshTests(unittest.TestCase):
    def setUp(self):
        self.rows=json.loads((r.ROOT/'public/starters.json').read_text())

    def test_places(self):
        self.assertEqual(len(list(r.dedup(self.rows*2))),len(self.rows))
        for row in self.rows:
            r.valid(row['url'])
            self.assertRegex(row['phone'],r'^\d{10}$')

    def test_discover(self):
        obj={'type':'node','id':25,'lat':37.76,'lon':-122.43,
             'tags':{'name':'Sample','opening_hours':'Tu 11:00-21:00','cuisine':'vietnamese','website':'https://example.org'}}
        items=list(r.candidates({'elements':[obj]}))
        self.assertEqual(items[0]['city'],'San Francisco')
        def fetch(url):
            return url,'text/html',('<a href="/menu">Menu</a>' if url.endswith('.org') else '<h3>Phở Gà</h3><p>onion and chicken</p>').encode()
        with patch.object(r,'fetch',fetch):
            result=r.build([],{},items)
        self.assertEqual(result['matched'],1)
        self.assertEqual(result['places'][0]['coordinates'],[37.76,-122.43])
        self.assertEqual(result['places'][0]['openingHours'],'Tu 11:00-21:00')
        self.assertIn('onion',result['places'][0]['evidence'])
        self.assertEqual(result['places'][0]['source'],'https://example.org/menu')
        old=r.build([],result,[],lambda _:None)
        self.assertFalse(old['places'][0]['fresh'])
        old['places'][0]['checked']='2000-01-01'
        self.assertFalse(r.build([],old,[],lambda _:None)['places'])

    def test_parsing(self):
        text,links=r.extract('https://example.org','text/html',b'<script>grilled salmon</script><a href="https://other.example/menu">menu</a><h3>Chicken thigh</h3>')
        self.assertEqual(set(r.dishes(text,0)),{'skewer'})
        self.assertEqual(links,[])
        self.assertFalse(r.dishes('Salmon roll',2))
        self.assertEqual(set(r.dishes('Salmon sashimi',2)),{'raw'})
        self.assertFalse(r.dishes('chicken noodle soup',0))

    def test_url_policy(self):
        for u in ('http://example.org','https://127.0.0.1','https://x.local','https://user@example.org','file:///etc/hosts','https://example.org:8080'):
            with self.assertRaises(ValueError):
                r.valid(u)
        with patch.object(r.socket,'getaddrinfo',return_value=[(None,None,None,None,('10.0.0.1',443))]):
            with self.assertRaises(ValueError):
                r.request('https://example.org')

    def test_named_dish_beats_other_salmon(self):
        text='Broiled salmon with teriyaki sauce\nE10. Salmon Shioyaki\n$19.49\nBroiled salmon, lightly salted'
        row=r.dishes(text,0,self.rows[0])
        self.assertIn('lightly salted',row['grill'])
        self.assertNotIn('teriyaki',row['grill'])

    def test_separate_menu_numbers(self):
        row=r.dishes('18 - Chicken Noodle Soup\n20 - Rare Beef Noodle Soup',3)
        self.assertNotIn('Beef',row['pho'])
        self.assertFalse(r.dishes('Tuna, salmon, white fish sashimi in salad',2,self.rows[3]))

    def test_directory_outage_rechecks_known_places(self):
        old=dict(self.rows[0],id='osmn25',fresh=True,checked=str(r.TODAY))
        seen=[]
        report=r.build([],dict(places=[old]),[],lambda p:seen.append(p['id']))
        self.assertEqual(seen,['osmn25'])
        self.assertFalse(report['discoveryOK'])
        self.assertEqual(report['places'][0]['id'],old['id'])
        self.assertFalse(report['places'][0]['fresh'])

    def test_south_bay(self):
        for city in ['San José','Santa Clara','Mountain View']:
            obj={'type':'node','id':37,'tags':{'name':'Example','website':'https://example.org','addr:city':city,'cuisine':'thai'}}
            item=next(r.candidates({'elements':[obj]}))
            self.assertIn(item['city'],r.SOUTH)

    def test_menu_choices(self):
        rows=r.alternatives('Avocado roll\nChicken teriyaki\nTofu fried rice\nAvocado roll','https://example.org',{})
        self.assertEqual(len(rows),3)
        self.assertTrue(all(x['source']=='https://example.org' for x in rows))
