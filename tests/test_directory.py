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

